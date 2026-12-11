import fs from 'node:fs';
import { describe, it, expect } from 'vitest';

describe('license & asset compliance', () => {
  it('ships AGPL-3.0 LICENSE and upstream credits without proprietary Gym Visual media', () => {
    expect(fs.readFileSync('LICENSE', 'utf8')).toContain('GNU AFFERO GENERAL PUBLIC LICENSE');
    const notice = fs.readFileSync('NOTICE.md', 'utf8');
    expect(notice).toContain('DuarteSantos8');
    expect(notice).toContain('InlitX');
    expect(notice).toContain('MuscleMap');
    expect(notice).toContain('ExerciseDB v1');
    expect(notice).toContain('hasaneyldrm/exercises-dataset');
    expect(fs.readFileSync('CREDITS.md', 'utf8')).toContain('CC BY-SA 4.0');
    expect(fs.existsSync('public/exercise-media')).toBe(false);
  });
});
