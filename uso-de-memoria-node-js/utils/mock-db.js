export function generateUser(id) {
  return {
    id,
    name: `Usuário Mock DB ${id}`,
    email: `usuario.mock.db.${id}@empresa.local`,
    role: id % 3 === 0 ? 'Admin' : 'User',
    createdAt: new Date(2020 + (id % 5), id % 12, (id % 28) + 1).toISOString(),
    preferences: {
      theme: id % 2 === 0 ? 'dark' : 'light',
      notifications: id % 4 === 0,
      language: id % 3 === 0 ? 'pt-BR' : 'en-US'
    },
    metadata: {
      lastLogin: new Date().toISOString(),
      ipAddress: `192.168.1.${id % 255}`,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      tags: ['active', 'verified', 'premium', 'beta-tester'].slice(0, (id % 4) + 1)
    }
  };
}
