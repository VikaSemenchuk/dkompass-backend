// Token log: "new" is only the part NOT served from cache, so we also show the total prompt size.
export function formatUsage(usage: {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}): string {
  const write = usage.cache_creation_input_tokens ?? 0;
  const read = usage.cache_read_input_tokens ?? 0;
  const total = usage.input_tokens + write + read;
  return `total_in=${total} (new=${usage.input_tokens} cache_write=${write} cache_read=${read}) out=${usage.output_tokens}`;
}
