import type { BuildInput, BuildResult } from './modelTypes';
import type { PreparedDrawing } from './paths/process';
import type { PrepDrawingInput } from './prepInput';
import type { WorkerProjectSlice } from './assembleBuildInput';

/** Cache-hit: drawing already prepared on main / previous worker run. */
export type BuildOnlyRequest = {
  id: number;
  kind: 'build';
  input: BuildInput;
};

/** Cache-miss: SVG prep + solid build entirely off the main thread. */
export type PrepAndBuildRequest = {
  id: number;
  kind: 'prepAndBuild';
  prep: PrepDrawingInput;
  project: WorkerProjectSlice;
};

export type GeometryWorkerRequest = BuildOnlyRequest | PrepAndBuildRequest;

export type GeometryWorkerResponse = {
  id: number;
  drawing?: PreparedDrawing;
  result?: BuildResult;
  error?: string;
};
