import { collectRssItems } from '../src/content/rssCollector.js';

async function main() {
  console.log('RSS kaynaklari dogrulaniyor...\n');
  const { items, errors, sourceStats } = await collectRssItems({ timeoutMs: 12000 });

  for (const stat of sourceStats) {
    if (stat.ok) {
      const latest = stat.latestPublishedAt ? stat.latestPublishedAt.slice(0, 16).replace('T', ' ') : 'tarih yok';
      console.log(
        `[OK]   [${stat.category.padEnd(6)}] ${stat.name} (${stat.count} oge, son: ${latest})`,
      );
      if (stat.sampleTitle) {
        console.log(`       Ornek: ${stat.sampleTitle}`);
      }
    } else {
      console.log(`[FAIL] [${stat.category.padEnd(6)}] ${stat.name} -> ${stat.error}`);
      console.log(`       URL: ${stat.url}`);
    }
  }

  console.log(`\nOzet: ${sourceStats.filter((s) => s.ok).length}/${sourceStats.length} kaynak aktif, toplam ${items.length} benzersiz haber.`);
  if (errors.length > 0) {
    console.log(`${errors.length} kaynak calismadi; MVP'den cikarilabilir veya URL guncellenebilir.`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Beklenmeyen hata:', err);
  process.exit(1);
});
