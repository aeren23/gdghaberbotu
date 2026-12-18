import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateDraft } from '../src/content/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SAMPLES_DIR = path.resolve(__dirname, '../samples');

async function main() {
  const count = Number(process.argv[2] || 10);
  await fs.mkdir(SAMPLES_DIR, { recursive: true });

  const excludeIds = [];
  const generated = [];

  console.log(`Gercek RSS haberlerinden ${count} ornek taslak uretiliyor...\n`);

  for (let i = 1; i <= count; i += 1) {
    try {
      const draft = await generateDraft({
        excludeIds,
        recordAsSeen: false,
      });

      excludeIds.push(draft.id);
      generated.push(draft);

      const fileName = `sample-${String(i).padStart(2, '0')}-${draft.category}.md`;
      const content = [
        `# Ornek Taslak #${i}`,
        '',
        `- **Kategori:** ${draft.category}`,
        `- **Kaynak:** ${draft.source}`,
        `- **Karakter sayisi:** ${draft.text.length}/600`,
        `- **URL:** ${draft.url}`,
        '',
        '## Taslak Mesaji',
        '',
        '```text',
        draft.text,
        '```',
        '',
      ].join('\n');

      await fs.writeFile(path.join(SAMPLES_DIR, fileName), content, 'utf8');
      console.log(`[${i}/${count}] Kaydedildi: samples/${fileName} (${draft.text.length} karakter)`);
    } catch (err) {
      console.error(`[${i}/${count}] Uretilemedi: ${err.message}`);
      break;
    }
  }

  console.log(`\nTamamlandi: ${generated.length}/${count} ornek taslak samples/ klasorune yazildi.`);
}

main().catch((err) => {
  console.error('Hata:', err);
  process.exit(1);
});
