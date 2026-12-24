import { copyFile, mkdir } from 'node:fs/promises';

const directory = new URL('../public/receipt-ocr/', import.meta.url);
await mkdir(directory, { recursive: true });
const assets = {
  'tesseract.esm.min.js': 'tesseract.js/dist/tesseract.esm.min.js',
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  'tesseract-core-lstm.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'tesseract-core-lstm.wasm': 'tesseract.js-core/tesseract-core-lstm.wasm',
  'spa.traineddata.gz': '@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz',
  'LICENSE-tesseract.txt': 'tesseract.js/LICENSE.md',
  'LICENSE-core.txt': 'tesseract.js-core/LICENSE',
};
await Promise.all(Object.entries(assets).map(([name, source]) =>
  copyFile(new URL('../node_modules/'+source, import.meta.url), new URL(name,directory))));
