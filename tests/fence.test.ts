import { describe, expect, it } from 'vitest'
import {
  isFenceClosing,
  parseFenceOpening,
  stripFencePrefix
} from '../src/renderer/src/editor/blocks/fence'

describe('container fenced code helpers', () => {
  it('parses list and blockquote container prefixes', () => {
    expect(parseFenceOpening('   > ```powershell')).toEqual({
      prefix: '   > ',
      marker: '```',
      info: 'powershell'
    })
    expect(parseFenceOpening('     ```ts')).toEqual({
      prefix: '     ',
      marker: '```',
      info: 'ts'
    })
  })

  it('strips container prefixes from code and closing fence lines', () => {
    expect(stripFencePrefix('   > Write-Host "hi"', '   > ')).toBe('Write-Host "hi"')
    expect(stripFencePrefix('   > ```', '   > ')).toBe('```')
    expect(stripFencePrefix('     code', '     ')).toBe('code')
    expect(isFenceClosing('   > ```', '   > ', '```')).toBe(true)
    expect(isFenceClosing('   > ~~~', '   > ', '```')).toBe(false)
  })
})
