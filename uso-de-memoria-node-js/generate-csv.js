import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const filePath = path.join(__dirname, 'large-dataset.csv');

console.log('Gerando arquivo CSV grande...');
const writeStream = fs.createWriteStream(filePath);

writeStream.write('id,name,email,role,salary,joinDate,bio\n');

const totalRows = 100000;
let i = 0;

function write() {
  let ok = true;
  while (i < totalRows && ok) {
    i++;
    const id = i;
    const name = `Funcionário Antigravity ${id}`;
    const email = `funcionario.antigravity.${id}@empresa.com`;
    const role = ['Developer', 'Manager', 'Analyst', 'Designer', 'Director'][id % 5];
    const salary = (3000 + (id % 10) * 1000).toFixed(2);
    const joinDate = new Date(2020, 0, (id % 365) + 1).toISOString().split('T')[0];
    const bio = `Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Funcionário número ${id} especializado em desenvolvimento.`;

    const row = `${id},"${name}","${email}","${role}",${salary},${joinDate},"${bio}"\n`;

    if (i === totalRows) {
      writeStream.write(row, 'utf-8', () => {
        writeStream.end();
        console.log(`Arquivo CSV gerado com sucesso: ${filePath} (${totalRows} linhas)`);
      });
    } else {
      ok = writeStream.write(row);
    }
  }

  if (i < totalRows) {
    writeStream.once('drain', write);
  }
}

write();
