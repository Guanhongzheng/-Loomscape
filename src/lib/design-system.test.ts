import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buttonClassName } from '@/components/ui/button';

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return tsxFiles(full);
    return full.endsWith('.tsx') ? [full] : [];
  });
}

describe('design system baseline', () => {
  it('keeps TSX typography and card radii on semantic tokens', () => {
    const offenders: string[] = [];
    for (const file of tsxFiles(join(process.cwd(), 'src'))) {
      const source = readFileSync(file, 'utf8');
      if (/text-\[\d+(?:\.\d+)?px\]/.test(source)) offenders.push(`${file}: font px`);
      if (/\brounded-(?:xl|2xl)\b/.test(source)) offenders.push(`${file}: legacy radius`);
    }
    expect(offenders).toEqual([]);
  });

  it('routes shared buttons through the control radius', () => {
    expect(buttonClassName({ variant: 'primary', size: 'md' })).toContain('rounded-control');
    expect(buttonClassName({ variant: 'outline', size: 'sm' })).toContain('text-small');
  });
});
