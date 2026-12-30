/* ================================================================
   art.js ― この端末に保存した絵を、絵文字の代わりに出す（第1話と第2話で同じファイル）
   ----------------------------------------------------------------
   ・絵のファイルは、このリポジトリに入れません。大人用のメニューで選んだ絵を、
     小さくして、この端末のブラウザの中（IndexedDB の eevee-art）だけに残します。どこにも送りません。
   ・絵がないキャラクターは、絵文字のままです。
   ・ゲームの記録とは別の場所なので、「記録を消す」や新しい版への切りかえでは消えません。
   ================================================================ */
"use strict";
const Art = (() => {
  // ファイルの名前（第1話の pc-images と同じ）と、キャラクターの名前
  const LIST = [["eevee", "イーブイ"], ["glaceon", "グレイシア"], ["sylveon", "ニンフィア"], ["espeon", "エーフィ"], ["umbreon", "ブラッキー"], ["vaporeon", "シャワーズ"], ["flareon", "ブースター"], ["jolteon", "サンダース"], ["leafeon", "リーフィア"]];
  // 第1話の最終章で出す場面の絵：保存する名前と、ファイルの名前（pc-images の kaisou と ending.png と同じ）
  const SCENES = [...LIST.slice(1).map(([k, n]) => ["kaisou/" + k, n]), ["ending", "エンディング"]];
  const DB = "eevee-art", BOX = "art", SIZE = 400, WIDE = 1280;   // 小さくしたあとの、長いほうの大きさ（顔の絵・場面の絵）
  const urls = {};            // 名前（eevee など） → 画面で使う場所（blob:）
  let onChange = () => {};
  const key = (n) => (LIST.find((x) => x.includes(n)) || [])[0];
  const isScene = (k) => SCENES.some((x) => x[0] === k);
  const count = () => LIST.filter(([k]) => urls[k]).length;

  // ---- 端末の中の保存場所 ----
  const open = () => new Promise((ok, ng) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(BOX);
    r.onsuccess = () => ok(r.result);
    r.onerror = r.onblocked = () => ng(r.error || new Error("blocked"));
  });
  const run = async (mode, f) => {
    const db = await open();
    try {
      return await new Promise((ok, ng) => { const t = db.transaction(BOX, mode), q = f(t.objectStore(BOX)); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => ng(t.error || new Error("abort")); });
    } finally { db.close(); }
  };
  const show = (k, data) => {
    const [head, body] = data.split(","), b = atob(body), a = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
    if (urls[k]) URL.revokeObjectURL(urls[k]);
    urls[k] = URL.createObjectURL(new Blob([a], { type: head.slice(5).split(";")[0] }));
  };
  // 保存した絵を読む。読めなくても、ゲームは絵文字で進む
  const load = async () => {
    try {
      const [ks, vs] = [await run("readonly", (s) => s.getAllKeys()), await run("readonly", (s) => s.getAll())];
      ks.forEach((k, i) => { if ((key(k) === k || isScene(k)) && typeof vs[i] === "string") show(k, vs[i]); });
    } catch { /* 保存場所が使えない */ }
    if (Object.keys(urls).length) onChange();
    return count();
  };

  // ---- 選んだ絵を小さくして、残す ----
  const shrink = (file, wide) => new Promise((ok, ng) => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const r = Math.min(1, (wide ? WIDE : SIZE) / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(im.naturalWidth * r)); c.height = Math.max(1, Math.round(im.naturalHeight * r));
      c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u);
      c.width > 1 && c.height > 1 ? ok(wide ? c.toDataURL("image/jpeg", 0.92) : c.toDataURL("image/png")) : ng(new Error("size"));
    };
    im.onerror = () => { URL.revokeObjectURL(u); ng(new Error("image")); };
    im.src = u;
  });
  // [[名前, ファイル], …] を残す。戻り値：入れた数、読めなかったファイル、保存できたか
  const put = async (pairs) => {
    const bad = []; let n = 0, kept = true;
    for (const [k, f] of pairs) {
      let d; try { d = await shrink(f, isScene(k)); } catch { bad.push(f.name); continue; }
      show(k, d); n++;
      try { await run("readwrite", (s) => s.put(d, k)); } catch { kept = false; }
    }
    if (n) { try { await navigator.storage?.persist?.(); } catch { /* 頼めなくても進む */ } onChange(); }
    return { n, bad, kept };
  };
  const clear = async () => { try { await run("readwrite", (s) => s.clear()); } catch { return false; } for (const k in urls) { URL.revokeObjectURL(urls[k]); delete urls[k]; } onChange(); return true; };
  // ファイルの名前から、どの絵かを決める。英語の名前は顔の絵、カタカナの名前と ending は場面の絵
  //   （「eevee (1).png」「eevee 2.png」のように、番号が付いてもよい）
  const byName = (f) => {
    const s = f.name.normalize("NFKC").replace(/\.[^.]*$/, "").replace(/[\s_-]*(\(\d+\)|(?<=[\s_-])\d+)$/, "").trim().toLowerCase();
    return (LIST.find((x) => x[0] === s) || SCENES.find((x) => x[1] === s || x[0] === s) || [])[0];
  };
  const lack = (list) => list.filter(([k]) => !urls[k]).map((x) => x[1]);
  const missing = () => lack(LIST), missingScenes = () => lack(SCENES);
  // 場面の絵：data.js の image（「kaisou/グレイシア.png」「ending.png」）から、保存した絵の場所を返す
  const scene = (path) => { const n = String(path).normalize("NFC").replace(/\.[^.]*$/, "").split("/").pop(); return urls[(SCENES.find((x) => x[1] === n || x[0] === n) || [])[0]] || ""; };

  // ---- 大人用のメニューの中身 ----
  const CSS = ".artgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:10px 0}.artgrid button{display:grid;justify-items:center;gap:2px;min-height:92px;padding:6px 2px;font-size:13px;line-height:1.3}.artgrid img,.artgrid i{width:54px;height:54px;object-fit:contain;font-style:normal;display:grid;place-items:center;font-size:13px;opacity:1}.artgrid i{opacity:.6}";
  // scenes：true で、場面の絵（回想とエンディング）も選べるようにする（第1話）
  const menu = (box, cls = "sub", warn = "", scenes = false) => {
    if (!document.getElementById("artcss")) document.head.insertAdjacentHTML("beforeend", `<style id="artcss">${CSS}</style>`);
    let slot = "", sure = false;
    box.innerHTML = `${warn ? `<p class="artwarn"><b>${warn}</b></p>` : ""}<p class="artres" role="status"></p><p class="artnow"></p><p class="small">選んだ絵は、この端末の中だけに保存します。どこにも送りません。第1話と第2話を同じブラウザでひらくときは、同じ絵を使います。</p><div class="stack"><button type="button" class="${cls} artall">絵をまとめて選ぶ</button></div><p class="small">名前が eevee.png や glaceon.png などの絵は、自動で当てはまります。ちがう名前の絵は、下のキャラクターを押して1枚ずつ選びます。</p>${scenes ? '<p class="small">回想の絵（グレイシア.png など8枚）と ending.png も、いっしょに選べます。</p><p><b>顔の絵</b></p>' : ""}<div class="artgrid"></div>${scenes ? '<p><b>回想とエンディングの絵</b></p><p class="scnow"></p><div class="artgrid scgrid"></div>' : ""}<div class="stack"><button type="button" class="${cls} artdel">保存した絵を消す</button></div><input type="file" accept="image/*" multiple hidden class="artin"><input type="file" accept="image/*" hidden class="artone">`;
    const $ = (q) => box.querySelector(q), say = (t) => { $(".artres").textContent = t; };
    const cell = ([k, n]) => `<button type="button" class="${cls}" data-art="${k}">${urls[k] ? `<img src="${urls[k]}" alt="">` : "<i>なし</i>"}${n}</button>`;
    const draw = () => {
      $(".artnow").textContent = count() ? `${LIST.length}匹のうち、${count()}匹の絵が入っています。${missing().length ? `まだない絵：${missing().join("、")}` : ""}` : "絵は入っていません。絵文字で進みます。";
      $(".artgrid").innerHTML = LIST.map(cell).join("");
      if (scenes) {
        const m = missingScenes();
        $(".scnow").textContent = `${SCENES.length}枚のうち、${SCENES.length - m.length}枚が入っています。${m.length && m.length < SCENES.length ? `まだない絵：${m.join("、")}` : ""}`;
        $(".scgrid").innerHTML = SCENES.map(cell).join("");
      }
      box.querySelectorAll("[data-art]").forEach((b) => b.addEventListener("click", () => { slot = b.dataset.art; $(".artone").click(); }));
      sure = false; $(".artdel").textContent = "保存した絵を消す"; $(".artdel").hidden = !Object.keys(urls).length;
    };
    const take = async (pairs, rest) => {
      say("読みこんでいます……");
      const r = await put(pairs); draw();
      say([r.n ? `${r.n}枚の絵を入れました。` : "絵は入りませんでした。", rest.length ? `名前が合わないファイル：${rest.join("、")}。下のボタンを押して、1枚ずつ選んでください。` : "", r.bad.length ? `読めなかったファイル：${r.bad.join("、")}。` : "", r.kept ? "" : "この端末に保存できませんでした。とじると、絵文字にもどります。"].join(""));
    };
    $(".artall").addEventListener("click", () => $(".artin").click());
    $(".artin").addEventListener("change", (e) => { const F = [...e.target.files]; e.target.value = "";
      const to = (f) => { const k = byName(f); return k && (scenes || !isScene(k)) ? k : ""; };
      if (F.length) take(F.filter(to).map((f) => [to(f), f]), F.filter((f) => !to(f)).map((f) => f.name));
    });
    $(".artone").addEventListener("change", (e) => { const f = e.target.files[0]; e.target.value = ""; if (f && slot) take([[slot, f]], []); });
    $(".artdel").addEventListener("click", async () => { if (!sure) { sure = true; $(".artdel").textContent = "本当に消しますか？　もう一度押すと消えます"; return; } const ok = await clear(); draw(); say(ok ? "保存した絵を消しました。" : "消せませんでした。"); });
    draw();
  };
  return { url: (n) => urls[key(n)] || "", count, missing, missingScenes, scene, load, menu, change: (f) => { onChange = f; }, names: LIST };
})();
