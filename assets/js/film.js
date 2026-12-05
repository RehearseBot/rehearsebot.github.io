// The film, in a dialog. Nothing is fetched until the reader opens it: then the poster and one stream, 1080p when the
// player is at least 1000 device pixels wide, else 720p (phones, or when the browser asks to save data).

export function initFilm() {
  const dialog = document.querySelector("[data-film-dialog]");
  if (!dialog) return;
  const video = dialog.querySelector("video");
  const open = () => {
    if (!video.src) {
      const saveData = navigator.connection && navigator.connection.saveData;
      const player = Math.min(1280, 0.94 * window.innerWidth) * Math.min(window.devicePixelRatio || 1, 2);
      video.poster = video.dataset.poster;
      video.preload = "auto";   // load even if the browser refuses to start playing by itself
      video.src = player >= 1000 && !saveData ? video.dataset.hd : video.dataset.sd;
    }
    dialog.showModal();
    video.play().catch(() => {});   // autoplay may be refused; the controls stay
  };
  for (const b of document.querySelectorAll("[data-film]")) b.addEventListener("click", open);
  const close = () => { video.pause(); dialog.close(); };
  dialog.querySelector("[data-film-close]").addEventListener("click", close);
  dialog.addEventListener("click", (e) => { if (e.target === dialog) close(); });   // the backdrop
  dialog.addEventListener("close", () => video.pause());   // Escape
}
