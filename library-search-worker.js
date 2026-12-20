'use strict';

importScripts('./library-data.js');

self.addEventListener('message', async ({ data: { id, action, criteria, ids } }) => {
  try {
    if (action === 'duplicates') {
      const byId = await ManhajLibrary.verbatimDuplicates();
      const groupToLight = new Map();
      const pairs = [];
      for (const [entryId, group] of byId.entries()) {
        let light = groupToLight.get(group);
        if (!light) {
          light = {
            entries: group.entries.map(e => ({
              type: 'q',
              part: e.part,
              item: { id: e.item.id, order: e.item.order, part: e.part }
            }))
          };
          groupToLight.set(group, light);
        }
        pairs.push([entryId, light]);
      }
      self.postMessage({ id, result: pairs });
      return;
    }
    if (action === 'resolveIds') {
      const wanted = new Set(Array.isArray(ids) ? ids : []);
      const found = [];
      if (wanted.size) {
        const volumes = await ManhajLibrary.collection('');
        for (const volume of volumes) {
          for (const entry of volume.qEntries) {
            const eid = ManhajLibrary.itemId(entry.item, entry.part);
            if (wanted.has(eid)) {
              found.push([eid, entry]);
              wanted.delete(eid);
              if (!wanted.size) break;
            }
          }
          if (!wanted.size) break;
        }
      }
      self.postMessage({ id, result: found });
      return;
    }
    self.postMessage({ id, result: await ManhajLibrary.search(criteria) });
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
});
