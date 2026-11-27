/**
 * Baileys announces the linked device as online on every connection open unless this is exactly
 * `false`. The same value is the global presence an accepted send republishes when the caller never
 * PUT /presence. Default `true` matches Baileys' own `markOnlineOnConnect`.
 */
export function baileysMarkOnlineOnConnect(): boolean {
  return process.env.BAILEYS_MARK_ONLINE_ON_CONNECT !== 'false';
}
