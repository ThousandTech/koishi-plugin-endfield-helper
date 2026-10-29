import { App, type Session } from 'koishi'
import SQLite from '@koishijs/plugin-database-sqlite'
import Mock from '@koishijs/plugin-mock'
import { Endfield } from '../src'
import { defaults, type Config } from '../src/config'
import { binding, mockTransport } from './fixtures'
export async function harness(config: Partial<Config> = {}, transport = mockTransport()) {
  const app = new App({ prefix: ['/', ''], autoAssign: true, autoAuthorize: 1 })
  app.plugin(SQLite, { path: ':memory:' })
  app.plugin(Mock, { selfId: '514' })
  // Rendering is separately tested with real Chrome; command tests deliberately exercise text fallback.
  app.set('puppeteer', { page: async () => { throw new Error('fixture renderer unavailable') } } as any)
  let service!: Endfield
  app.plugin({ name: 'endfield-test', inject: ['database', 'puppeteer'], apply: ctx => { service = new Endfield(ctx, { ...defaults, apiKey: 'fixture-key', enableTasks: false, signInInterval: 0, ...config }, transport) } })
  await app.start()
  await app.mock.initUser('1001', 4)
  await app.mock.initChannel('group1', '514')
  await service.store.save({ ...binding })
  const session = (userId = '1001', channelId?: string): Session => {
    const session = app.mock.session({ user: { id: userId }, channel: { id: channelId || `private:${userId}`, type: channelId ? 0 : 1 }, guild: channelId ? { id: channelId } : undefined })
    // Mock.session constructs an unattached Satori session. Real dispatch installs send;
    // direct service tests supply that transport explicitly.
    session.send = async () => []
    return session
  }
  return { app, service, session, client: app.mock.client('1001'), close: () => app.stop() }
}
