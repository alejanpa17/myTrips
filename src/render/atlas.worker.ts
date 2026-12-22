import { makeAtlas } from "./atlas";
self.onmessage = async (e) => {
  const atlas = await makeAtlas(e.data);
  self.postMessage(atlas, { transfer: [atlas.bitmap] });
};
