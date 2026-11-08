import { PrismaClient, TenantRole, UserStatus } from '@prisma/client';
import { config as loadDotenv } from 'dotenv';
import * as argon2 from 'argon2';

loadDotenv({ path: ['.env', '../../.env'] });

const prisma = new PrismaClient();

async function main() {
  const email = process.env.SEED_DEMO_EMAIL ?? 'owner@demo.local';
  const password = process.env.SEED_DEMO_PASSWORD ?? 'Demo1234!';

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

  const tenant = await prisma.tenant.upsert({
    where: { slug: 'demo' },
    create: {
      name: 'Demo Workspace',
      slug: 'demo',
      timezone: 'UTC',
      locale: 'en',
    },
    update: {},
  });

  const user = await prisma.user.upsert({
    where: { email },
    create: {
      email,
      name: 'Demo Owner',
      passwordHash,
      emailVerifiedAt: new Date(),
      status: UserStatus.ACTIVE,
      locale: 'en',
      timezone: 'UTC',
    },
    update: {
      passwordHash,
      emailVerifiedAt: new Date(),
      status: UserStatus.ACTIVE,
    },
  });

  await prisma.tenantMember.upsert({
    where: { tenantId_userId: { tenantId: tenant.id, userId: user.id } },
    create: {
      tenantId: tenant.id,
      userId: user.id,
      role: TenantRole.OWNER,
      status: 'ACTIVE',
      joinedAt: new Date(),
      availability: 'ONLINE',
    },
    update: {
      role: TenantRole.OWNER,
      status: 'ACTIVE',
    },
  });

  console.log(`Seeded tenant demo with owner ${email} / ${password}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
