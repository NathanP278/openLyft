export type WeightLogSource = 'manual' | 'apple_health' | 'openlift';

export interface WeightLogEntry {
  id: string;
  date: string; // YYYY-MM-DD local calendar date
  weightKg: number;
  note?: string;
  source: WeightLogSource;
  recordedAt: string; // ISO-8601 UTC
  createdAt: number; // epoch ms
  updatedAt: number; // epoch ms
}

export type SyncTableName =
  | 'workouts'
  | 'routines'
  | 'routineFolders'
  | 'customExercises'
  | 'exerciseConfigs'
  | 'gymProfiles'
  | 'weightLogs'
  | 'bodyMeasurements'
  | 'userSettings'
  | 'trainingDays';

export interface SyncTombstone {
  id: string; // `${tableName}:${recordId}`
  tableName: SyncTableName;
  recordId: string;
  deletedAt: number;
}

export interface SuiteBridgeStatus {
  configured: boolean;
  mode: 'shared-db' | 'rest-bridge' | 'file-only';
  peerHost?: string;
}
