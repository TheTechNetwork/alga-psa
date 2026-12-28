// `vitest --merge-reports` restores the shards' module graph with empty module
// bodies, and the shards loaded the provider through that graph. The query gives
// the merge its own copy instead of the empty one.
export { default } from './vitest-coverage-provider.mjs?merge';
