-- A third seller plan next to BASIC and PRO, shared by quickpay and quickshop.
ALTER TYPE "quicksystems"."AccountType" ADD VALUE IF NOT EXISTS 'NETWORK';
