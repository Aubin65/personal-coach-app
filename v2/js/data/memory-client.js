// Faux GitHub en mémoire : tests, et mode `?mock=1` (écritures gardées dans l'onglet).
// Même interface que github-client.js : get, put, del, list, dispatch.
export function memoryClient(files = {}, { fallback } = {}) {
  const store = new Map(Object.entries(files));
  let n = 0;
  const sha = () => `mem-${++n}`;
  const shas = new Map([...store.keys()].map((k) => [k, sha()]));
  const client = {
    dirs: {},
    dispatched: [],
    writes: [],
    async get(path) {
      if (store.has(path)) return store.get(path) === null ? null : { content: store.get(path), sha: shas.get(path) };
      if (fallback) {
        const content = await fallback(path);
        if (content != null) { store.set(path, content); shas.set(path, sha()); return { content, sha: shas.get(path) }; }
      }
      return null;
    },
    async put(path, content, message, sha0) {
      // Comme GitHub : écrire avec un sha dépassé est refusé.
      if (sha0 && store.get(path) != null && sha0 !== shas.get(path)) throw Object.assign(new Error(`409 : ${path}`), { status: 409 });
      store.set(path, content); shas.set(path, sha());
      client.writes.push({ path, message });
      const dir = path.slice(0, path.lastIndexOf("/")), name = path.slice(path.lastIndexOf("/") + 1);
      if (client.dirs[dir] && !client.dirs[dir].includes(name)) client.dirs[dir].push(name);
    },
    async del(path, message) {
      store.set(path, null);
      client.writes.push({ path, message, deleted: true });
      const dir = path.slice(0, path.lastIndexOf("/")), name = path.slice(path.lastIndexOf("/") + 1);
      if (client.dirs[dir]) client.dirs[dir] = client.dirs[dir].filter((x) => x !== name);
    },
    async list(dir) {
      if (client.dirs[dir]) return client.dirs[dir].map((name) => ({ name, path: `${dir}/${name}`, type: "file" }));
      const prefix = `${dir}/`;
      return [...store.entries()]
        .filter(([k, v]) => v !== null && k.startsWith(prefix) && !k.slice(prefix.length).includes("/"))
        .map(([k]) => ({ name: k.slice(prefix.length), path: k, type: "file" }));
    },
    async dispatch(workflow) { client.dispatched.push(workflow); },
  };
  return client;
}
