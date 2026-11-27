import { baileysMarkOnlineOnConnect } from '../../engine/baileys-mark-online';
import { EngineRegistry } from '../../engine/engine-registry.service';
import type { IWhatsAppEngine } from '../../engine/interfaces/whatsapp-engine.interface';
import { PresenceStore } from './presence-store.service';
import { SessionErrorStore } from './session-error-store.service';
import { SessionRestrictionStore } from './session-restriction-store.service';
import { SessionService } from './session.service';

const SESSION = 'sess-1';
const CHAT = '628123456789@c.us';

const ORIGINAL_ENGINE = process.env.ENGINE_TYPE;
const ORIGINAL_ONLINE = process.env.BAILEYS_MARK_ONLINE_ON_CONNECT;

function build(engineType?: string | null) {
  const presence = new PresenceStore();
  const registry = new EngineRegistry();
  const engine = {
    setOnlinePresence: jest.fn().mockResolvedValue(undefined),
    sendChatState: jest.fn().mockResolvedValue(undefined),
  };
  registry.set(SESSION, engine as unknown as IWhatsAppEngine);
  const configService =
    engineType === null ? undefined : { get: (key: string) => (key === 'engine.type' ? engineType : undefined) };
  const service = new SessionService(
    {} as never,
    {} as never,
    {} as never,
    registry,
    {} as never,
    new SessionErrorStore(),
    new SessionRestrictionStore(),
    presence,
    {} as never,
    {} as never,
    {} as never,
    configService as never,
  );
  return { service, engine, presence, registry };
}

describe('baileysMarkOnlineOnConnect', () => {
  afterEach(() => {
    if (ORIGINAL_ONLINE === undefined) delete process.env.BAILEYS_MARK_ONLINE_ON_CONNECT;
    else process.env.BAILEYS_MARK_ONLINE_ON_CONNECT = ORIGINAL_ONLINE;
  });

  it('defaults to online, and only the exact string false stays offline', () => {
    delete process.env.BAILEYS_MARK_ONLINE_ON_CONNECT;
    expect(baileysMarkOnlineOnConnect()).toBe(true);
    process.env.BAILEYS_MARK_ONLINE_ON_CONNECT = 'false';
    expect(baileysMarkOnlineOnConnect()).toBe(false);
    process.env.BAILEYS_MARK_ONLINE_ON_CONNECT = 'true';
    expect(baileysMarkOnlineOnConnect()).toBe(true);
  });
});

describe('SessionService.restoreOwnPresence', () => {
  afterEach(() => {
    if (ORIGINAL_ENGINE === undefined) delete process.env.ENGINE_TYPE;
    else process.env.ENGINE_TYPE = ORIGINAL_ENGINE;
    if (ORIGINAL_ONLINE === undefined) delete process.env.BAILEYS_MARK_ONLINE_ON_CONNECT;
    else process.env.BAILEYS_MARK_ONLINE_ON_CONNECT = ORIGINAL_ONLINE;
  });

  it('republishes the last PUT, ahead of the Baileys default', async () => {
    const { service, engine, presence } = build('baileys');
    process.env.BAILEYS_MARK_ONLINE_ON_CONNECT = 'false';
    presence.setOwnIntent(SESSION, true);

    await service.restoreOwnPresence(SESSION);

    expect(engine.setOnlinePresence).toHaveBeenCalledTimes(1);
    expect(engine.setOnlinePresence).toHaveBeenCalledWith(true);
    expect(engine.sendChatState).not.toHaveBeenCalled();
    expect(presence.getOwnIntent(SESSION)).toBe(true);
  });

  it('republishes an offline PUT even when Baileys would announce available', async () => {
    const { service, engine, presence } = build('baileys');
    delete process.env.BAILEYS_MARK_ONLINE_ON_CONNECT;
    presence.setOwnIntent(SESSION, false);

    await service.restoreOwnPresence(SESSION);

    expect(engine.setOnlinePresence).toHaveBeenCalledWith(false);
    expect(presence.getOwnIntent(SESSION)).toBe(false);
  });

  it('uses the Baileys connect default when nobody called PUT', async () => {
    const { service, engine, presence } = build('baileys');
    delete process.env.BAILEYS_MARK_ONLINE_ON_CONNECT;

    await service.restoreOwnPresence(SESSION);

    expect(engine.setOnlinePresence).toHaveBeenCalledWith(true);
    expect(presence.getOwnIntent(SESSION)).toBeUndefined();
  });

  it('stays offline when BAILEYS_MARK_ONLINE_ON_CONNECT is false and nobody called PUT', async () => {
    const { service, engine } = build('baileys');
    process.env.BAILEYS_MARK_ONLINE_ON_CONNECT = 'false';

    await service.restoreOwnPresence(SESSION);

    expect(engine.setOnlinePresence).toHaveBeenCalledWith(false);
  });

  it('reads ENGINE_TYPE when the config service is absent', async () => {
    const { service, engine } = build(null);
    process.env.ENGINE_TYPE = 'baileys';
    delete process.env.BAILEYS_MARK_ONLINE_ON_CONNECT;

    await service.restoreOwnPresence(SESSION);

    expect(engine.setOnlinePresence).toHaveBeenCalledWith(true);
  });

  it('publishes nothing on whatsapp-web.js until a PUT remembers a choice', async () => {
    const { service, engine } = build('whatsapp-web.js');
    process.env.ENGINE_TYPE = 'baileys';

    await service.restoreOwnPresence(SESSION);

    expect(engine.setOnlinePresence).not.toHaveBeenCalled();
    expect(engine.sendChatState).not.toHaveBeenCalled();
  });

  it('still republishes a PUT on whatsapp-web.js', async () => {
    const { service, engine, presence } = build('whatsapp-web.js');
    presence.setOwnIntent(SESSION, true);

    await service.restoreOwnPresence(SESSION);

    expect(engine.setOnlinePresence).toHaveBeenCalledWith(true);
  });

  it('clears typing before the global presence, in that order', async () => {
    const { service, engine } = build('baileys');
    const order: string[] = [];
    engine.sendChatState.mockImplementation(() => {
      order.push('paused');
      return Promise.resolve();
    });
    engine.setOnlinePresence.mockImplementation(() => {
      order.push('online');
      return Promise.resolve();
    });

    await service.restoreOwnPresence(SESSION, CHAT);

    expect(engine.sendChatState).toHaveBeenCalledWith(CHAT, 'paused');
    expect(order).toEqual(['paused', 'online']);
  });

  it('clears typing on whatsapp-web.js without announcing a global presence nobody set', async () => {
    const { service, engine } = build('whatsapp-web.js');

    await service.restoreOwnPresence(SESSION, CHAT);

    expect(engine.sendChatState).toHaveBeenCalledWith(CHAT, 'paused');
    expect(engine.setOnlinePresence).not.toHaveBeenCalled();
  });

  it('publishes the global presence when clearing typing fails', async () => {
    const { service, engine } = build('baileys');
    delete process.env.BAILEYS_MARK_ONLINE_ON_CONNECT;
    engine.sendChatState.mockRejectedValue(new Error('no lid'));

    await service.restoreOwnPresence(SESSION, CHAT);

    expect(engine.setOnlinePresence).toHaveBeenCalledWith(true);
  });

  it('does not throw when republishing presence fails', async () => {
    const { service, engine, presence } = build('baileys');
    presence.setOwnIntent(SESSION, true);
    engine.setOnlinePresence.mockRejectedValue(new Error('socket closed'));

    await expect(service.restoreOwnPresence(SESSION)).resolves.toBeUndefined();
    expect(presence.getOwnIntent(SESSION)).toBe(true);
  });

  it('does not publish when the session has no engine', async () => {
    const { service, engine, registry } = build('baileys');
    registry.delete(SESSION);

    await expect(service.restoreOwnPresence(SESSION, CHAT)).resolves.toBeUndefined();

    expect(engine.sendChatState).not.toHaveBeenCalled();
    expect(engine.setOnlinePresence).not.toHaveBeenCalled();
  });

  it('does not publish on an engine replaced while typing was cleared', async () => {
    const { service, engine, registry } = build('baileys');
    const replacement = {
      setOnlinePresence: jest.fn().mockResolvedValue(undefined),
      sendChatState: jest.fn().mockResolvedValue(undefined),
    };
    engine.sendChatState.mockImplementation(() => {
      registry.set(SESSION, replacement as unknown as IWhatsAppEngine);
      return Promise.resolve();
    });

    await service.restoreOwnPresence(SESSION, CHAT);

    expect(engine.setOnlinePresence).not.toHaveBeenCalled();
    expect(replacement.setOnlinePresence).not.toHaveBeenCalled();
  });
});
