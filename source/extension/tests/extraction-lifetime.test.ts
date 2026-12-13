import {test,expect} from 'bun:test';
import {EventEmitter} from 'node:events';
import {createExtractionLifetime} from '../shared/extraction-lifetime';

test('host shutdown signals permanently prevent publishing unfinished extractions',()=>{
  for(const event of ['SIGINT','SIGTERM','disconnect']){
    const events=new EventEmitter(),lifetime=createExtractionLifetime(events);
    expect(()=>lifetime.assertActive()).not.toThrow();events.emit(event);
    expect(()=>lifetime.assertActive()).toThrow('will resume after reopening');
    lifetime.dispose();expect(events.listenerCount(event)).toBe(0);
  }
});
test('only the authenticated desktop shutdown message stops extraction',()=>{
  const events=new EventEmitter(),lifetime=createExtractionLifetime(events,'fixture-token');
  events.emit('message',{type:'bundle-shutdown',token:'wrong'});
  events.emit('message',{type:'other',token:'fixture-token'});
  expect(()=>lifetime.assertActive()).not.toThrow();
  events.emit('message',{type:'bundle-shutdown',token:'fixture-token'});
  expect(()=>lifetime.assertActive()).toThrow('will resume after reopening');lifetime.dispose();
});
test('switching apps or closing the frontend does not cancel a host extraction',()=>{
  const events=new EventEmitter(),lifetime=createExtractionLifetime(events);
  for(const event of ['visibilitychange','pagehide','client-disconnect'])events.emit(event);
  expect(()=>lifetime.assertActive()).not.toThrow();lifetime.dispose();
});
test('shutdown closes the owned browsing session once even when signals repeat',()=>{
  const events=new EventEmitter();let closes=0;const lifetime=createExtractionLifetime(events,undefined,()=>{closes++;});
  events.emit('SIGTERM');events.emit('disconnect');lifetime.interrupt();expect(closes).toBe(1);lifetime.dispose();
});
