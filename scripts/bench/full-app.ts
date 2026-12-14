import { runAnalyticsBench } from './analytics';
import { runCatalogSearchBench } from './catalog-search';
import { runImportExportBench } from './import-export';
import { runPlatesProgressionBench } from './plates-progression';
import { runRecoveryBench } from './recovery';

const results = [
  runCatalogSearchBench(),
  runAnalyticsBench(),
  runRecoveryBench(),
  runImportExportBench(),
  runPlatesProgressionBench(),
];

for (const line of results) {
  console.log(line);
}
