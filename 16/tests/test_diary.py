"""可复跑业务验收，只用临时 SQLite 和回环地址。"""
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
import json
from pathlib import Path
import struct
import sys
import tempfile
import threading
import unittest
import zlib

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from diary import Conflict, Invalid, Store
from run import make_server


def request(**changes):
    return dict(dict(action='start', task='lunch', friend='foam', place='食堂外廊',
                     time='12:05', points=2), **changes)


class DiaryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=ROOT / 'tests')
        self.addCleanup(self.temp.cleanup)
        self.store = Store(self.temp.name)

    def latest(self):
        return self.store.state()['talks'][0]

    def submit(self, **data):
        return self.store.apply(dict(data, version=self.store.state()['version']))

    def test_samples_match_three_downloaded_posters(self):
        state = self.store.state()
        self.assertEqual([t['mood'] for t in state['talks']], ['sun','rose','jade'])
        self.assertEqual([len(t['events']) for t in state['talks']], [6,4,2])
        self.assertEqual([t['status'] for t in state['talks']], ['已约好','已约好','对方婉拒'])
        files = sorted((ROOT / 'samples').glob('*.png'))
        self.assertEqual(len(files), 3)
        images = set()
        for talk, file in zip(state['talks'], files):
            self.assertIn(state['moods'][talk['mood']]['name'], file.name)
            self.assertIn(talk['job'], file.name)
            data = file.read_bytes()
            self.assertEqual(data[:8], b'\x89PNG\r\n\x1a\n')
            self.assertEqual(struct.unpack('>II', data[16:24]), (1200,1680))
            self.assertIn(f'"ProduceID":"diary-{talk["id"]}"'.encode(), data)
            pos = 8
            content = []
            while pos < len(data):
                length, name = struct.unpack_from('>I4s', data, pos)
                part = data[pos+8:pos+8+length]
                crc = struct.unpack_from('>I', data, pos+8+length)[0]
                self.assertEqual(zlib.crc32(name+part), crc)
                if name == b'IDAT':
                    content.append(part)
                pos += length+12
            self.assertEqual(name, b'IEND')
            pixels = zlib.decompress(b''.join(content))
            self.assertEqual(len(pixels), 1680*(1200*4+1))
            images.add(zlib.crc32(pixels))
        self.assertEqual(len(images), 3)

    def test_same_negotiation_in_all_three_voices_even_after_switch(self):
        phrases = {
            'sun': ('一起冲呀', '新方案', '好耶', '击掌'),
            'rose': ('有空再答复', '谢谢你愿意', '谢谢你呀', '到时候见呀'),
            'jade': ('请核对', '再次核对', '确认方案', '约定已成立'),
        }
        for mood, expected in phrases.items():
            with self.subTest(mood=mood):
                self.submit(action='mood', mood=mood)
                talk_id = self.submit(**request())
                before = self.latest()
                self.assertTrue(before['pending'])
                self.assertIsNone(before['agreement'])
                self.assertEqual(before['events'][-1]['detail'], '12:15  ·  3 积分')
                self.submit(action='mood', mood='rose' if mood!='rose' else 'jade')
                self.submit(action='revise', id=talk_id, time='12:28', points=4)
                self.submit(action='confirm', id=talk_id)
                talk = self.latest()
                self.assertEqual(talk['mood'], mood)
                self.assertEqual(talk['events'][:2], before['events'])
                self.assertEqual(talk['agreement'], '12:28  ·  4 积分')
                self.assertIn('时间和积分', talk['reply'])
                self.assertEqual([e['action'] for e in talk['events']],
                                 ['offer','counter','revise','ready','confirm','agreed'])
                self.assertEqual([e['seq'] for e in talk['events']], list(range(1,7)))
                self.assertEqual([e['points'] for e in talk['events']], [2,3,4,4,4,4])
                self.assertEqual([e['time'] for e in talk['events']], ['12:05','12:15']+['12:28']*4)
                mine = [e['message'] for e in talk['events'] if e['speaker']=='me']
                for text, token in zip(mine+[talk['ending']], expected):
                    self.assertIn(token, text)
                for event in talk['events']:
                    self.assertIn('食堂外廊', event['message'])
                    self.assertIn(event['time'], event['message'])
                    self.assertIn(str(event['points'])+' 积分', event['message'])

    def test_decline_and_busy_are_distinct(self):
        talk_id = self.submit(**request(friend='wave'))
        self.submit(action='decline', id=talk_id)
        self.assertEqual(self.latest()['status'], '我方婉拒')
        self.assertIsNone(self.latest()['agreement'])
        self.assertEqual(len(self.latest()['events']), 3)
        self.submit(**request(friend='leaf'))
        self.assertEqual(self.latest()['status'], '对方婉拒')
        self.assertIsNone(self.latest()['agreement'])
        self.assertEqual(len(self.latest()['events']), 2)
        with self.assertRaises(Conflict):
            self.submit(action='confirm', id=self.latest()['id'])

    def test_invalid_values_do_not_leave_partial_history(self):
        initial = self.store.state()
        for field, values in [
            ('points',[-1,51,2.5,True,'3',None]),
            ('time',['07:59','20:01','18:70','9:00','12:01:00','１２:１０']),
            ('task',['other',[]]), ('place',['任意地址',{}]), ('friend',['other',0]),
        ]:
            for value in values:
                with self.subTest(field=field,value=value), self.assertRaises(Invalid):
                    self.submit(**request(**{field:value}))
        for data in [request(extra='无关字段'), dict(action='mood', mood='other'),
                     dict(action='revise', id=9999, points=0, time='12:00')]:
            with self.assertRaises(Invalid):
                self.submit(**data)
        self.assertEqual(self.store.state(), initial)

    def test_bounds_and_independent_terms(self):
        for hour, points, outcome, desired, cost in [
            ('08:00',0,'counter','12:15',3), ('20:00',50,'ready','20:00',50),
            ('12:15',3,'ready','12:15',3), ('10:05',7,'counter','12:15',7),
            ('18:00',0,'counter','18:00',3)
        ]:
            with self.subTest(hour=hour,points=points):
                talk_id = self.submit(**request(time=hour, points=points))
                last = self.latest()['events'][-1]
                self.assertEqual((last['action'],last['time'],last['points']), (outcome,desired,cost))
                reply = self.latest()['reply']
                self.assertEqual('时间' in reply, hour != desired)
                self.assertEqual('积分' in reply, points != cost)
                self.submit(action='confirm', id=talk_id)
                self.assertEqual(self.latest()['status'],'已约好')
                self.assertEqual(self.latest()['agreement'],last['detail'])

    def test_persistence_and_repeat_decision(self):
        self.submit(action='mood',mood='jade')
        talk_id = self.submit(**request())
        pending = self.store.state()
        self.store = Store(self.temp.name)
        self.assertEqual(pending,self.store.state())
        with self.assertRaises(Conflict):
            self.submit(**request())
        self.submit(action='confirm',id=talk_id)
        saved = self.store.state()
        with self.assertRaises(Conflict):
            self.submit(action='decline',id=talk_id)
        self.assertEqual(Store(self.temp.name).state(),saved)

    def test_revision_limit_and_refusal(self):
        talk_id = self.submit(**request())
        with self.assertRaises(Invalid):
            self.submit(action='revise',id=talk_id,time='12:15',points=3)
        with self.assertRaises(Invalid):
            self.submit(action='revise',id=talk_id,time='12:28',points=51)
        self.assertEqual(len(self.latest()['events']),2)
        self.submit(action='revise',id=talk_id,time='12:02',points=4)
        self.assertEqual(self.latest()['events'][-1]['detail'],'12:15  ·  4 积分')
        with self.assertRaises(Invalid):
            self.submit(action='revise',id=talk_id,time='12:27',points=4)
        self.submit(action='decline',id=talk_id)
        self.assertEqual(len(self.latest()['events']),5)
        self.assertIsNone(self.latest()['agreement'])

    def test_only_one_window_can_commit(self):
        talk_id = self.submit(**request())
        version = self.store.state()['version']
        def write(choice):
            try:
                self.store.apply(dict(version=version,id=talk_id,action=choice))
                return 'saved'
            except Conflict:
                return 'stale'
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertCountEqual(pool.map(write, ['confirm','decline']), ['saved','stale'])
        self.assertIn(self.latest()['status'],['已约好','我方婉拒'])
        self.assertIn(len(self.latest()['events']),[3,4])
        self.assertEqual(self.store.state()['version'],version+1)

    def test_local_http_contract(self):
        with make_server(0, self.temp.name) as server:
            runner = threading.Thread(target=server.serve_forever, daemon=True)
            runner.start()
            def call(path, data=None, **headers):
                conn = HTTPConnection('127.0.0.1',server.server_port,timeout=3)
                try:
                    payload = json.dumps(data) if data is not None else None
                    conn.request('GET' if payload is None else 'POST',path,payload,
                                 headers={'Content-Type':'application/json',**headers})
                    response = conn.getresponse()
                    return response.status,response.read()
                finally:
                    conn.close()
            try:
                self.assertEqual(server.server_address[0], '127.0.0.1')
                self.assertIn('豚豚日记'.encode(),call('/')[1])
                for path in ('/data/diary.sqlite3','/run.py','/../diary.py','/unknown'):
                    self.assertEqual(call(path)[0],404)
                body = request(version=0)
                self.assertEqual(call('/api/action',body,Origin='https://example.invalid')[0],403)
                self.assertEqual(call('/api/action',body,Host='example.invalid')[0],403)
                self.assertEqual(call('/api/action',body,**{'Content-Type':'text/plain'})[0],415)
                self.assertEqual(call('/api/action',request(points=51,version=0))[0],400)
                self.assertEqual(call('/api/action',body)[0],200)
                self.assertEqual(call('/api/action',body)[0],409)
                self.assertTrue(json.loads(call('/api/state')[1])['talks'][0]['pending'])
            finally:
                server.shutdown()
                runner.join()


if __name__ == '__main__':
    unittest.main(verbosity=2)
