const pending = new WeakMap<object, Map<string, Promise<unknown>>>();

/** Các lời gọi trùng (cùng client, cùng key) đang chờ dùng chung một request; xong là bỏ, không cache kết quả. */
export function sharePending<T>(owner: object, key: string, load: () => Promise<T>): Promise<T> {
  const requests = pending.get(owner) ?? new Map<string, Promise<unknown>>();
  pending.set(owner, requests);
  let request = requests.get(key) as Promise<T> | undefined;
  if (!request) {
    request = load().finally(() => requests.delete(key));
    requests.set(key, request);
  }
  return request;
}
