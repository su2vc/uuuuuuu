import { packageFunction } from '../package-function.mjs';

await packageFunction(import.meta.url, ['index.mjs']);
