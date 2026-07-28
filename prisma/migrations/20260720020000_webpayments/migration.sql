-- CreateTable
CREATE TABLE "quicksystems"."websites" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "redirectUrl" TEXT,
    "subscribed" BOOLEAN NOT NULL DEFAULT false,
    "subscriptionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "websites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quicksystems"."checkout_buttons" (
    "id" TEXT NOT NULL,
    "websiteId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "currency" "quicksystems"."Currency" NOT NULL DEFAULT 'PLN',
    "redirectUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "checkout_buttons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quicksystems"."guild_products" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "currency" "quicksystems"."Currency" NOT NULL DEFAULT 'PLN',
    "grantRoleId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "guild_products_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "quicksystems"."guilds" ADD COLUMN "ownerId" TEXT,
    ADD COLUMN "setupCompleted" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "subscriptionId" TEXT,
    ADD COLUMN "notifyOnSale" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE UNIQUE INDEX "websites_domain_key" ON "quicksystems"."websites"("domain");
CREATE INDEX "websites_ownerId_idx" ON "quicksystems"."websites"("ownerId");
CREATE INDEX "checkout_buttons_websiteId_idx" ON "quicksystems"."checkout_buttons"("websiteId");
CREATE INDEX "guild_products_guildId_idx" ON "quicksystems"."guild_products"("guildId");
CREATE INDEX "guilds_ownerId_idx" ON "quicksystems"."guilds"("ownerId");

-- AddForeignKey
ALTER TABLE "quicksystems"."websites" ADD CONSTRAINT "websites_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "quicksystems"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quicksystems"."checkout_buttons" ADD CONSTRAINT "checkout_buttons_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "quicksystems"."websites"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quicksystems"."guild_products" ADD CONSTRAINT "guild_products_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "quicksystems"."guilds"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quicksystems"."guilds" ADD CONSTRAINT "guilds_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "quicksystems"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
