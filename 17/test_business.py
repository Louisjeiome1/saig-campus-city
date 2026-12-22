from __future__ import annotations

import tempfile
import threading

from kitchen import Store


def test_idempotency_and_price_lock():
    with tempfile.TemporaryDirectory() as folder:
        store = Store(folder)
        menu = store.menu()["dishes"]
        dish = next(d for d in menu if d["name"] == "鱼籽炸酱面")
        request = {
            "key": "a" * 32,
            "mode": "堂食",
            "items": [{"id": dish["id"], "version": dish["version"], "price": dish["price"], "qty": 1}],
        }
        first = store.place_order(request)
        second = store.place_order(request)
        assert first == second
        assert len(store.board()["orders"]) == 1
        old = store.place_order({**request, "key": "b" * 32})
        assert old["total"] == dish["price"]
        store.edit({
            "id": dish["id"], "version": dish["version"], "name": dish["name"],
            "category": dish["category"], "description": dish["description"],
            "flavor": dish["flavor"], "price": 2500, "sold": False,
        })
        changed = {**request, "key": "c" * 32}
        try:
            store.place_order(changed)
        except Exception as exc:
            assert "更新" in str(exc)
        else:
            raise AssertionError("old menu snapshot was accepted after price edit")


def test_sold_out_and_stage_conflict():
    with tempfile.TemporaryDirectory() as folder:
        store = Store(folder)
        dish = next(d for d in store.menu()["dishes"] if d["name"] == "葱油拌面")
        store.edit({
            "id": dish["id"], "version": dish["version"], "name": dish["name"],
            "category": dish["category"], "description": dish["description"],
            "flavor": dish["flavor"], "price": dish["price"], "sold": True,
        })
        request = {
            "key": "d" * 32, "mode": "打包",
            "items": [{"id": dish["id"], "version": dish["version"], "price": dish["price"], "qty": 1}],
        }
        try:
            store.place_order(request)
        except Exception as exc:
            assert "售罄" in str(exc)
        else:
            raise AssertionError("sold-out dish was accepted")


def test_parallel_same_key():
    with tempfile.TemporaryDirectory() as folder:
        store = Store(folder)
        dish = store.menu()["dishes"][0]
        request = {
            "key": "e" * 32, "mode": "堂食",
            "items": [{"id": dish["id"], "version": dish["version"], "price": dish["price"], "qty": 1}],
        }
        results = []
        errors = []
        def worker():
            try:
                results.append(store.place_order(request))
            except Exception as exc:
                errors.append(exc)
        threads = [threading.Thread(target=worker) for _ in range(12)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        assert len(results) == 12, errors
        assert len({item["id"] for item in results}) == 1
        assert len(store.board()["orders"]) == 1


if __name__ == "__main__":
    test_idempotency_and_price_lock()
    test_sold_out_and_stage_conflict()
    test_parallel_same_key()
    print("business tests passed")
