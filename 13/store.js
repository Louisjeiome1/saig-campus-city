"use strict";

// One read-write transaction serializes tabs and persists the order and ledger together.
const Journal = (() => {
  const key = "sandbox-v1";
  const name = "saig13." + location.pathname;
  let db, volatile, channel;

  function open(onChange) {
    return new Promise(resolve => {
      try {
        const request = indexedDB.open(name, 1);
        request.onupgradeneeded = () => request.result.createObjectStore("books");
        request.onerror = () => resolve(false);
        request.onsuccess = () => {
          db = request.result;
          if ("BroadcastChannel" in window) {
            channel = new BroadcastChannel(name);
            channel.onmessage = onChange;
          }
          resolve(true);
        };
      } catch { resolve(false); }
    });
  }

  function next(previous, command, now) {
    let book = previous || Escrow.create(now);
    const priorVersion = book.version;
    const expired = Escrow.expire(book,now);
    let change = !previous || expired > 0;
    let id, message = "";
    if (command) {
      try {
        if (command.version !== priorVersion) throw Error("另一个窗口已更新账本，请核对后再操作。");
        if (command.action === "reset") book = Escrow.create(now,command.samples);
        else id = Escrow.apply(book,command,now);
        change = true;
      } catch (error) { message = error.message; }
    }
    if (change) {
      const check = Escrow.audit(book);
      if (!check.ok) throw Error(check.error);
      book.version = priorVersion + 1;
    }
    return {book, change, id, message, expired};
  }

  function run(command) {
    if (!db) {
      const result = next(structuredClone(volatile),command,Date.now());
      volatile = result.book;
      return Promise.resolve(result);
    }
    return new Promise((resolve,reject) => {
      const tx = db.transaction("books","readwrite");
      const store = tx.objectStore("books");
      const get = store.get(key);
      let result, failure;
      get.onsuccess = () => {
        try {
          result = next(get.result,command,Date.now());
          if (result.change) store.put(result.book,key);
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
      tx.oncomplete = () => {
        if (result.change) channel?.postMessage(result.book.version);
        resolve(result);
      };
      tx.onabort = () => reject(failure || tx.error || Error("本机存储失败，请重试。"));
    });
  }
  return {open,run};
})();
