import { describe, it, expect } from 'vitest'
import { restoreUndefinedArgs } from '../../src/main/services/WebServerService'

describe('restoreUndefinedArgs (web RPC)', () => {
  it('turns JSON nulls back into the undefined args the client sent', () => {
    // musicGetStats(undefined, 'lib1') arrives as [null, 'lib1'] with undef [0]
    const wire = JSON.parse(JSON.stringify({ args: [undefined, 'lib1'], undef: [0] }))
    expect(wire.args).toEqual([null, 'lib1'])
    expect(restoreUndefinedArgs(wire.args, wire.undef)).toEqual([undefined, 'lib1'])
  })

  it('keeps real nulls and ignores bad indexes', () => {
    expect(restoreUndefinedArgs([null, 'x'], [1, 5, -1, 0.5, '0'])).toEqual([null, 'x'])
    expect(restoreUndefinedArgs([null], undefined)).toEqual([null])
    expect(restoreUndefinedArgs('not-an-array', [0])).toEqual([])
  })
})
