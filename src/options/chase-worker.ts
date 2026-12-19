import { coverage, type Catalog, type Chase } from "../shared/focus";

self.onmessage = ({ data }: MessageEvent<{ catalog: Catalog; list: Chase[] }>) => {
  self.postMessage(coverage(data.catalog, data.list));
};
