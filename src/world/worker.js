// Bakgrundstråd som bygger terrängrutor och vegetation.
import { buildChunkData, buildVegData, VEG_TYPES, buildTownData, TOWN_CATS } from './chunkgen.js';

self.onmessage = (e) => {
  const job = e.data;
  if (job.kind === 'chunk') {
    const d = buildChunkData(job.x0, job.z0, job.size, job.seg);
    self.postMessage({ id: job.id, ...d }, [d.pos.buffer, d.nor.buffer, d.col.buffer, d.rk.buffer, d.ao.buffer, d.wall.buffer, d.idx.buffer]);
  } else if (job.kind === 'veg') {
    const d = buildVegData(job.x0, job.z0, job.size, job.seed, job.density);
    const transfer = [];
    for (const t of VEG_TYPES) transfer.push(d[t].mats.buffer, d[t].cols.buffer);
    self.postMessage({ id: job.id, veg: d }, transfer);
  } else if (job.kind === 'town') {
    const d = buildTownData(job.i, job.j);
    if (!d) return self.postMessage({ id: job.id, town: null });
    const transfer = [d.colliders.buffer];
    for (const t of TOWN_CATS) transfer.push(d.cats[t].mats.buffer, d.cats[t].cols.buffer);
    self.postMessage({ id: job.id, town: d }, transfer);
  }
};
