window.Inspections = (() => {
  "use strict";
  const labels = { missing: "缺项", mismatch: "不符", review: "待复核", done: "已完成" };
  const latest = point => point.shots.at(-1);
  const decision = shot => shot?.reviews.at(-1);
  const statusOf = point => decision(latest(point))?.status || latest(point)?.result.status || "missing";
  const key = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, "0")).join("");
  const conflict = "记录已在其他窗口更新，请刷新后再操作。";
  let database;

  function example() {
    return {
      id: "sample", name: "江岸灵感市集", revision: key(),
      points: [
        ["A01", "主背景", "正对舞台，拍全背景板、桁架与两侧音箱。"],
        ["A02", "签到桌", "正对签到区，保留桌面、桌贴与后方立牌。"],
        ["B01", "东侧导视", "拍全导视牌与底座，留意主会场箭头方向。"],
        ["B02", "交流区", "拍全背景、两组沙发与中央茶几。"]
      ].map(([code, name, guidance]) => ({ code, name, guidance, id: key(), art: code, shots: [] }))
    };
  }

  function open() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("saig28-site-inspections", 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        const projects = db.createObjectStore("projects", { keyPath: "id" });
        projects.createIndex("byName", "name", { unique: true });
        projects.add(example());
        db.createObjectStore("images");
        db.createObjectStore("settings");
      };
      request.onsuccess = () => {
        database = request.result;
        database.onversionchange = () => database.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("请关闭其他验收窗口再刷新。"));
    });
  }

  function read(store, id) {
    return new Promise((resolve, reject) => {
      const source = database.transaction(store).objectStore(store);
      const request = id === undefined ? source.getAll() : source.get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  // All mutations run inside one read-modify-write transaction, including image blobs.
  function write(id, change) {
    return new Promise((resolve, reject) => {
      const tx = database.transaction(["projects", "images", "settings"], "readwrite");
      const projects = tx.objectStore("projects");
      const images = tx.objectStore("images");
      const settings = tx.objectStore("settings");
      let failure, result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure || tx.error || new Error("写入被中断，请重试。"));
      const request = projects.get(id);
      request.onsuccess = () => {
        try {
          result = change(request.result, { projects, images, settings });
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
    });
  }

  function createProject(name) {
    const id = key();
    return write(id, (_, { projects, settings }) => {
      projects.add({ id, name, revision: key(), points: [] });
      settings.put(id, "active");
      return id;
    });
  }

  function selectProject(id) {
    return write(id, (project, { settings }) => {
      if (!project) throw new Error(conflict);
      settings.put(id, "active");
      return id;
    });
  }

  function removeProject(snapshot) {
    return write(snapshot.id, (project, { projects, images, settings }) => {
      if (project?.revision !== snapshot.revision) throw new Error(conflict);
      for (const point of project.points) {
        if (!point.art) images.delete(point.id);
        for (const shot of point.shots) images.delete(shot.id);
      }
      if (project.id === "sample") projects.put(example());
      else projects.delete(project.id);
      settings.put("sample", "active");
      return "sample";
    });
  }

  function mutate(projectId, change) {
    return write(projectId, (project, stores) => {
      if (!project) throw new Error(conflict);
      const value = change(project, stores.images);
      project.revision = key();
      stores.projects.put(project);
      return value;
    });
  }

  function addPoint(projectId, info, reference) {
    return mutate(projectId, (project, images) => {
      if (project.points.some(p => p.code === info.code)) throw new Error("编号已存在，请换一个编号。");
      if (!(reference instanceof Blob) || !reference.size) throw new Error("请先选择效果图。");
      const id = key();
      images.add(reference, id);
      project.points.push({ ...info, id, shots: [] });
      return id;
    });
  }

  function current(project, snapshot) {
    const point = project.points.find(p => p.id === snapshot.id);
    const shot = latest(snapshot);
    const saved = point && latest(point);
    if (!point || saved?.id !== shot?.id || saved?.reviews.length !== shot?.reviews.length) {
      throw new Error(conflict);
    }
    return point;
  }

  function save(projectId, snapshot, draft, note) {
    if (draft.pointId !== snapshot.id || draft.projectId !== projectId || !draft.photo?.size) {
      throw new Error("照片与当前点位不匹配，请重新选择。");
    }
    return mutate(projectId, (project, images) => {
      const point = current(project, snapshot);
      const used = project.points.find(p => p.shots.some(s => s.signature === draft.signature));
      if (used) throw new Error("这张照片已用于 " + used.code + "，请重新拍摄，避免重复打卡。");
      const id = key();
      images.add(draft.photo, id);
      point.shots.push({ id, signature: draft.signature, result: draft.result,
        time: Date.now(), note, simulated: draft.simulated, reviews: [] });
    });
  }

  function review(projectId, snapshot, status, reason) {
    return mutate(projectId, project => {
      const shot = latest(current(project, snapshot));
      if (!shot || !["done", "mismatch", "review"].includes(status) || !reason.trim()) {
        throw new Error("请选择结论并填写复核依据。");
      }
      shot.reviews.push({ status, reason, time: Date.now() });
    });
  }

  function removeLatest(projectId, snapshot) {
    return mutate(projectId, (project, images) => {
      const point = current(project, snapshot);
      if (point.shots.length) images.delete(point.shots.pop().id);
      else if (!point.art) {
        images.delete(point.id);
        project.points = project.points.filter(p => p.id !== point.id);
      } else throw new Error("示例点位请通过重置示例项目恢复。");
    });
  }

  function summary(points) {
    const counts = { done: 0, missing: 0, mismatch: 0, review: 0 };
    for (const p of points) counts[statusOf(p)]++;
    counts.percent = points.length ? Math.round(100 * counts.done / points.length) : 0;
    return counts;
  }

  function localTime(time) {
    const date = new Date(time);
    const pad = n => String(n).padStart(2, "0");
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate())
      + " " + pad(date.getHours()) + ":" + pad(date.getMinutes()) + ":" + pad(date.getSeconds());
  }

  function csvCell(value) {
    let text = String(value ?? "");
    if (/^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/u.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  }

  function csv(project) {
    const rows = [["项目", "点位编号", "点位名称", "当前状态", "打卡次数", "最近打卡时间",
      "图像初判", "变化面积", "色差", "明暗差", "初判依据", "现场备注", "复核结论", "复核依据", "复核时间", "选图来源"]];
    for (const point of project.points) {
      const shot = latest(point), human = decision(shot);
      const result = shot?.result;
      rows.push([project.name, point.code, point.name, labels[statusOf(point)], point.shots.length,
        shot && localTime(shot.time), result && labels[result.status], result && result.area + "%",
        result && result.chroma + "%", result && result.structure + "%", result?.reasons.join("、"),
        shot?.note, human && labels[human.status], human?.reason, human && localTime(human.time),
        shot && (shot.simulated ? "内置样例" : "本地选图")]);
    }
    return "\ufeff" + rows.map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
  }

  return {
    open, projects: () => read("projects"), active: () => read("settings", "active"),
    image: id => read("images", id), project: id => read("projects", id), createProject,
    selectProject, removeProject, addPoint, save, review, removeLatest, latest, decision,
    statusOf, summary, labels, localTime, csv
  };
})();
