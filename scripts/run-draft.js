import { generateDraft } from '../src/content/index.js';

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const sameItemArg = args.find((a) => a.startsWith('--same='));
  const sameItemId = sameItemArg ? sameItemArg.slice('--same='.length) : undefined;

  const draft = await generateDraft({
    sameItemId,
    recordAsSeen: !dryRun,
    onMetrics: (m) => {
      console.error('[Metrikler]', JSON.stringify(m));
    },
  });

  console.log('\n================ URETILEN TASLAK ================\n');
  console.log(draft.text);
  console.log('\n=================================================');
  console.log(`Karakter: ${draft.text.length}/600 | Kategori: ${draft.category} | Kaynak: ${draft.source} | ID: ${draft.id}`);
}

main().catch((err) => {
  console.error('Taslak uretilemedi:', err.message);
  process.exit(1);
});
