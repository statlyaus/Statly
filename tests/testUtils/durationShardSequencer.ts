import path from 'node:path';

import { BaseSequencer, type TestSpecification } from 'vitest/node';

import { longestFirst, medianSeconds, shardByDuration, type FileDurations } from './durationShards';
import outcomesSeconds from './outcomesFileDurations.json' with { type: 'json' };
import unitSeconds from './unitFileDurations.json' with { type: 'json' };

/**
 * Splits a suite across CI shards by measured duration, not by Vitest's hash of the path. Within a
 * shard the longest files start first, so the workers finish close together. See
 * docs/development/testing.md.
 */
function durationShardSequencer(durations: FileDurations) {
  return class extends BaseSequencer {
    override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
      const shard = this.ctx.config.shard;
      if (!shard) return files;
      return shardByDuration(files, this.key, durations, shard.count)[shard.index - 1];
    }

    override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
      return longestFirst(files, this.key, durations).map(({ item }) => item);
    }

    readonly key = (file: TestSpecification) =>
      path.relative(this.ctx.config.root, file.moduleId).split(path.sep).join('/');
  };
}

export const OutcomesShardSequencer = durationShardSequencer({
  measured: outcomesSeconds,
  unmeasuredSeconds: medianSeconds(outcomesSeconds),
});

// The unit list names only the slow files; the other 1,200 or so average under a second.
export const UnitShardSequencer = durationShardSequencer({
  measured: unitSeconds,
  unmeasuredSeconds: 0.5,
});
