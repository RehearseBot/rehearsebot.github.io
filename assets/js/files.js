// The address of a data, picture or film file. The built page lists each folder by its content (`data-files`, written by
// scripts/build_site.py) and the address carries that name, so that a browser holding an older file under the plain name,
// which a static host lets it keep for some minutes, does not give it to a newer script. Unbuilt, the address is the path.
const list = document.querySelector("script[data-files]"), named = list ? JSON.parse(list.textContent) : {};

export function fileAt(path) {
  const name = named[path.split("/").slice(0, 3).join("/")];
  return name ? `${path}?v=${name}` : path;
}
