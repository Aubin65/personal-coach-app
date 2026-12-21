// Mode `?mock=1` : lit les fichiers du repo servis en local (racine du repo),
// garde les écritures en mémoire dans l'onglet. Pour développer et vérifier
// sans jeton ni écriture sur GitHub.
import { memoryClient } from "./memory-client.js";

const ROOT = new URL("../../../", import.meta.url);

export function mockClient() {
  const client = memoryClient({}, {
    fallback: async (path) => {
      const res = await fetch(new URL(path, ROOT));
      return res.ok ? res.text() : null;
    },
  });
  const memList = client.list.bind(client);
  client.list = async (dir) => {
    const mem = await memList(dir);
    if (client.dirs[dir]) return mem;
    const res = await fetch(new URL(`${dir}/`, ROOT));
    if (!res.ok) { client.dirs[dir] = mem.map((e) => e.name); return mem; }
    const html = await res.text();
    const names = [...html.matchAll(/href="([^"?#]+)"/g)].map((m) => decodeURIComponent(m[1].split("/").filter(Boolean).pop() || ""))
      .filter((n) => /\.(json|md)$/.test(n));
    client.dirs[dir] = [...new Set([...names, ...mem.map((e) => e.name)])];
    return client.dirs[dir].map((name) => ({ name, path: `${dir}/${name}`, type: "file" }));
  };
  client.dispatch = async (w) => { client.dispatched.push(w); };
  return client;
}
