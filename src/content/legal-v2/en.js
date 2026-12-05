const M = "OWNER CONFIRMATION REQUIRED";

const PROVIDER = [
  "The service provider and the party to contracts concluded through the services is Karolina Kotecka, a natural person, ul. Szparagowa 1, 91-211 Łódź, Poland, e-mail: business@kotelek.dev, phone: +48 692 137 420.",
  `${M}: the legal form of the Provider's activity (registered business, unregistered activity or private person) and registration data (NIP, REGON, CEIDG entry), if any.`,
  "\"quick systems\" is a brand name under which the services operate. It is not a company, partnership or any other legal entity.",
];

export const en = {
  privacy: {
    title: "Privacy policy",
    summary: "What data we process in quickpay, the quickpay Discord bot and quickshop, why, who we share it with and how long we keep it.",
    sections: [
      {
        id: "scope",
        heading: "1. Scope",
        body: [
          "This policy covers the services operated under the quick systems brand:",
          [
            "quickpay: the service at https://quickpay.kotelek.dev (payment buttons on sellers' websites and the seller dashboard) and the quickpay Discord bot (selling roles and codes on Discord servers),",
            "quickshop: the service at https://quickshop.kotelek.dev (shops for Minecraft servers, public shop storefronts and the Minecraft plugin that delivers orders).",
          ],
          "Both services use one database and one user account. Signing in with Discord to quickpay or to quickshop uses the same account. Data export and account deletion cover both services.",
        ],
      },
      {
        id: "controller",
        heading: "2. Data controller",
        body: [
          "The controller of your personal data is Karolina Kotecka, a natural person, ul. Szparagowa 1, 91-211 Łódź, Poland.",
          "Contact on personal data matters: business@kotelek.dev, phone +48 692 137 420, or in writing to the controller's address.",
          `${M}: the legal form of the controller's activity and registration data (NIP, REGON, CEIDG entry), if any.`,
          "The controller has not appointed a data protection officer.",
          "\"quick systems\" is a brand name, not a legal entity. The controller named above is responsible for the processing.",
        ],
      },
      {
        id: "operations",
        heading: "3. Technical operation of the services",
        body: [
          "The day to day technical operation of the services (maintaining the code, deployments, the database, the bot server) is carried out on the controller's behalf by a person she has authorised, who has access to the systems and the data stored in them to the extent needed for that work. The controller's responsibility for the processing is unchanged.",
          `${M}: the legal basis of the cooperation between the controller and the person carrying out the technical operation (for example a contract, an authorisation to process data, a confidentiality undertaking).`,
        ],
      },
      {
        id: "account_data",
        heading: "4. Data of account holders (sellers and team members)",
        body: [
          "The data comes from you, from Discord (OAuth sign in) and from Stripe:",
          [
            "from Discord: user ID, display name, username, avatar address, e-mail address; in quickpay also the list of your Discord servers and your permissions on them (scopes identify, email, guilds, guilds.members.read), in quickshop the scopes identify and email,",
            "Discord access and refresh tokens and the sign in session record,",
            "service configuration: shops, products, categories, promo codes, vouchers, game server addresses, websites with payment buttons, webhook addresses, Discord server settings,",
            "Minecraft plugin API keys (with a label and the date of last use),",
            "billing data: connected Stripe account ID, Stripe customer and subscription IDs, plan (Basic or Pro), individual fee rate, history of sales, orders, refunds and disputes,",
            "images uploaded to quickshop (shop logo, product and category icons); file names contain the account ID,",
            "shop team invitations (e-mail address or Discord username of the invited person) and team memberships,",
            "shop theme drafts created in the quickshop theme editor and, if you connect a GitHub account, the GitHub login and account ID, the granted scopes, the encrypted GitHub access token, theme submissions (a copy of the submitted theme, the validation result, the pull request number, address and state, the fork and branch names) and the submission event log,",
            "the record of acceptance of the terms, the seller terms and the data processing agreement (document, version, date of acceptance, no IP address).",
          ],
          "We do not process payment card data. Card data and the data needed to verify sellers are collected and processed by Stripe.",
          "Theme submissions (quickshop): connecting a GitHub account is optional and is used only to submit themes to the public quick-systems/quickshop-themes repository. You sign in with GitHub (OAuth, scope public_repo). We store the GitHub access token encrypted, decrypt it only on the server right before a call to GitHub and never show it in the dashboard or in the data export. When you submit a theme, the service creates on your behalf a fork of the themes repository on your GitHub account, a branch with the theme files and a pull request; your GitHub login is recorded as the theme's author. The fork, the pull request and its content are public on GitHub and subject to GitHub's terms. An administrator reviews the submission; a theme is published only after that review. You can disconnect GitHub in the account settings: we then delete the token and try to revoke access in GitHub.",
        ],
      },
      {
        id: "buyer_data",
        heading: "5. Data of buyers",
        body: [
          "A buyer does not need an account. Depending on the sales channel we process:",
          [
            "quickpay payment button on a seller's website: the e-mail address entered in Stripe Checkout, product, amount, currency, payment ID, date, refund and dispute,",
            "purchase through the quickpay bot: Discord user ID and username, server, product, amount, currency, payment ID, the granted role and its expiry date, the code or message delivered, delivery status, the e-mail address from Stripe Checkout, refund and dispute,",
            "purchase in quickshop: in game nickname, the e-mail address from Stripe Checkout, purchased items and commands for the game server, amount, currency, payment ID, delivery status, voucher used, refund and dispute.",
          ],
          "The payment is made on the seller's Stripe account. The seller is the party to the sale. Point 9 describes how roles are split between the seller and the controller.",
        ],
      },
      {
        id: "discord_members",
        heading: "6. Discord server members and visitors",
        body: [
          "When you use the quickpay bot's commands on a Discord server, we process your Discord user ID and username, the server, the selected product and discount code and the payment link assigned to your ID. The bot uses only the Guilds intent and does not read message content. The bot sends buyers private messages about their purchase.",
          "The bot may post in the seller's channel that a given user has started a payment.",
          "Visitors of the services' pages: IP address and request data in hosting logs, rate limiting entries, Vercel Analytics statistics and browser storage entries described in the Cookie policy.",
        ],
      },
      {
        id: "purposes",
        heading: "7. Purposes and legal bases",
        body: [
          "We process data for the following purposes. The legal bases given are a proposal to be confirmed by a lawyer.",
          [
            "creating and running the account, Discord sign in, providing quickpay and quickshop: proposed basis Art. 6(1)(b) GDPR,",
            "handling buyers' payments and delivering products (Discord role, code, in game item), bot messages, purchase confirmation e-mails in quickshop: to the extent entrusted by the seller under the data processing agreement, otherwise proposed basis Art. 6(1)(b) or (f) GDPR,",
            "the Pro subscription and its billing: proposed basis Art. 6(1)(b) GDPR,",
            "the platform fee, billing records and tax obligations: proposed basis Art. 6(1)(c) GDPR,",
            "refunds, payment disputes, establishing, pursuing and defending claims: proposed basis Art. 6(1)(f) GDPR,",
            "security, rate limiting, abuse prevention: proposed basis Art. 6(1)(f) GDPR,",
            "Vercel Analytics visit statistics: consent given in the cookie banner (Art. 6(1)(a) GDPR), analytics is not loaded before consent,",
            "connecting a GitHub account, submitting themes (creating a fork, a branch and a pull request on the user's behalf) and reviewing submissions: proposed basis Art. 6(1)(b) GDPR,",
            "recording acceptance of documents and handling data subject rights: proposed basis Art. 6(1)(c) and (f) GDPR.",
          ],
          `${M}: confirmation of the legal bases by a lawyer.`,
          "We do not send marketing messages, do not sell data and do not profile users.",
          "Providing data is voluntary, but an account cannot be created without Discord sign in, and a purchase cannot be made without payment data.",
        ],
      },
      {
        id: "recipients",
        heading: "8. Recipients",
        body: [
          "We share data only to the extent needed to run the services:",
          [
            "Stripe (Stripe Connect and Stripe Checkout): payments, seller accounts, the Pro subscription; Stripe processes payment data as a separate controller under its own terms,",
            "Discord: OAuth sign in, the bot, messages to buyers, granting roles, notifications in sellers' channels; Discord acts as a separate controller,",
            "Vercel: application hosting, logs and Vercel Analytics,",
            "the PostgreSQL database server (self hosted Supabase): all data stored by the services,",
            "the provider of the server the Discord bot runs on,",
            "Cloudflare R2: storage of quickshop images,",
            "the SMTP mail provider: sending quickshop e-mails (purchase confirmations, invitations, welcome, data export, account deletion, refund and dispute notifications),",
            "GitHub: connecting a GitHub account (OAuth) and theme submissions; the author's login, the fork and the pull request are public on GitHub; GitHub acts as a separate controller,",
            "sellers: the data of their buyers (point 9),",
            "public authorities: only where the law requires it.",
          ],
          `${M}: name and location of the SMTP provider, provider and location of the bot server, owner and location of the database server, the role of each provider (processor or separate controller) and the status of data processing agreements with providers.`,
          "Auxiliary services that receive no account data: GitHub (the server downloads published shop themes, apart from the theme submissions described above), api.mcsrvstat.us (checking a game server's status from its address), api.frankfurter.app (exchange rates). The visitor's browser connects directly to Google Fonts (quickshop), mc-heads.net (player avatars on quickshop storefronts), Stripe and Discord servers (images), which reveals the IP address to these providers. Details are in the Cookie policy.",
        ],
      },
      {
        id: "seller_role",
        heading: "9. Sellers and their buyers' data",
        body: [
          "A seller sells their own products and is the party to the sale (merchant of record). The seller is the controller of their buyers' data. The controller of the services processes that data on the seller's behalf under the Data processing agreement, and for her own purposes (platform fee, billing, security, disputes, the bot's /purchases command) as a separate controller.",
          `${M}: the chosen role model must be confirmed by a lawyer.`,
          "The seller receives buyers' data in the dashboard and exports (e-mail address, in quickshop also the nickname), in webhooks sent to the address the seller sets (quickpay, including the buyer's e-mail address), in notifications in the seller's Discord channel (including the Discord username) and through the Minecraft plugin (nickname and commands to run). Shop team members see the shop's orders.",
          "A public quickshop storefront may show the nicknames of the five buyers who spent the most, with a character avatar from mc-heads.net, if the shop's theme includes that section.",
          `${M}: the legal basis of the public buyer list and the split of responsibility for it between the seller and the controller.`,
        ],
      },
      {
        id: "transfers",
        heading: "10. Transfers outside the European Economic Area",
        body: [
          "Some providers are based or process data outside the EEA, in particular in the United States: Stripe, Discord, Vercel, Cloudflare, GitHub, Google (Google Fonts) and, depending on the choice, the SMTP provider, the bot server provider and mc-heads.net.",
          `${M}: the transfer mechanism for each provider (for example an adequacy decision under the EU-U.S. Data Privacy Framework or standard contractual clauses), after checking current contracts and certifications.`,
        ],
      },
      {
        id: "retention",
        heading: "11. Retention",
        body: [
          "Periods that follow from how the services work:",
          [
            "sign in sessions: until sign out, at most 30 days; deleted immediately when the account is deleted,",
            "payment links created by the bot: deleted 30 days after the link expires,",
            "rate limiting entries (IP address or its shortened form, identifiers): deleted periodically, about 1 hour after the end of the limit window,",
            "the bot's local state on its server: records of granted roles up to 30 days, notice records up to 7 days,",
            "account data: until the account is deleted; on deletion it is removed or replaced with a technical identifier (point 13),",
            "the GitHub connection (login, scopes, encrypted token): until you disconnect it or delete the account; on account deletion we try to revoke access in GitHub and delete the connection data; theme drafts: deleted when the account is deleted,",
            "theme submissions (a copy of the theme, the validation result, pull request data) and the submission event log: kept after account deletion; the fork and the pull request on GitHub stay on your GitHub account and in the public history of the themes repository, and a published theme may still name your GitHub login as its author,",
            "records of sales, orders, refunds, disputes and fees and the record of acceptance of documents: kept after account deletion as records of billing and of the contracts concluded.",
          ],
          `${M}: the retention period of billing records, buyers' data in those records, acceptance records, the account deletion log, database backups and provider logs.`,
          `${M}: the retention period of theme submissions and the submission event log after account deletion, the basis for keeping them and the rules for removing the author's login from published themes on request.`,
        ],
      },
      {
        id: "rights",
        heading: "12. Your rights",
        body: [
          "You have the right to access your data and receive a copy, to rectification, erasure, restriction of processing, data portability, to object to processing based on legitimate interest and to withdraw consent at any time (without affecting processing before withdrawal).",
          "You have the right to lodge a complaint with the President of the Personal Data Protection Office (Prezes Urzędu Ochrony Danych Osobowych, ul. Stawki 2, 00-193 Warszawa, Poland).",
          "Send requests to business@kotelek.dev. We may ask you to confirm your identity, for example by signing in to the account or replying from the e-mail address the request concerns.",
          "A buyer who bought through the bot can see their purchases on a given server with the /purchases command.",
        ],
      },
      {
        id: "export_deletion",
        heading: "13. Data export and account deletion",
        body: [
          "Export: in quickpay a JSON file downloaded from the account page (and a CSV export of sales), in quickshop a JSON file sent to the account's e-mail address (at most 2 times per hour). The export covers data from both services, including acceptance records, theme drafts and submissions and the login of the connected GitHub account (without the token).",
          "You can delete the account yourself in the quickpay or quickshop dashboard. Deletion waits while matters involving other people's money must be settled first: receiving payments of a Discord server where the bot is present, existing shops, an active Pro subscription, open payment disputes and pending withdrawals.",
          "After deletion: we delete sessions, the Discord link with its tokens (and revoke access in Discord where possible), the GitHub connection with its token (and revoke access in GitHub where possible), theme drafts, API keys, team memberships and invitations and notices; we remove websites' domains, addresses and webhooks; we remove the name, avatar and username, and replace the e-mail address with a technical address.",
          "We keep the account record in a technical form (without contact data), Stripe IDs, records of sales and orders (including buyers' data in those records), the deletion log, the acceptance records and theme submissions with their event log. The account record cannot be deleted from the database.",
          `${M}: the period and the legal basis of keeping this data after account deletion.`,
        ],
      },
      {
        id: "cookies",
        heading: "14. Cookies and browser storage",
        body: [
          "Cookies, browser storage, analytics and external resources are described in the Cookie policy.",
        ],
      },
      {
        id: "security",
        heading: "15. Security",
        body: [
          "Measures include HTTPS connections, sessions stored on the server, verification of Stripe webhook signatures, signatures on webhooks sent to sellers, protection against cross site requests and rate limiting.",
        ],
      },
      {
        id: "age",
        heading: "16. Age of users",
        body: [`${M}: the minimum age of sellers and buyers and how minors are handled.`],
      },
      {
        id: "changes",
        heading: "17. Changes to this policy",
        body: [
          "Every version of the policy has a version identifier and a date. We announce material changes in the services.",
          `${M}: how and how far in advance changes are announced and the archive of previous versions.`,
        ],
      },
    ],
  },

  terms: {
    title: "Terms of service",
    summary: "Rules for using quickpay, the quickpay Discord bot and quickshop.",
    sections: [
      {
        id: "provider",
        heading: "1. Provider",
        body: PROVIDER,
      },
      {
        id: "definitions",
        heading: "2. Definitions",
        body: [
          [
            "Services: quickpay (https://quickpay.kotelek.dev with the quickpay Discord bot) and quickshop (https://quickshop.kotelek.dev with public shop storefronts and the Minecraft plugin),",
            "User: a person using the Services, in particular an account holder,",
            "Seller: a User who sells their own products through the Services,",
            "Buyer: a person who pays a Seller through the Services; a Buyer does not need an account,",
            "Account: the User's shared quickpay and quickshop account created by signing in with Discord.",
          ],
        ],
      },
      {
        id: "services",
        heading: "3. Services",
        body: [
          "The Provider provides the following services electronically:",
          [
            "running the Account and the dashboard,",
            "quickpay: payment buttons on Sellers' websites, selling roles and codes on Discord servers through the bot, notifications and webhooks for Sellers,",
            "quickshop: shops for Minecraft servers, public shop storefronts, order delivery through the Minecraft plugin, shop teams,",
            "the Pro subscription (paid, monthly), which changes the fee and limits.",
          ],
          "Payments are handled by Stripe. The Provider is not a party to the sale between a Seller and a Buyer and does not receive Buyers' money. The rules of selling are set out in the Seller terms.",
        ],
      },
      {
        id: "requirements",
        heading: "4. Technical requirements",
        body: [
          "Using the Services requires a device with internet access, a current browser with JavaScript and cookies enabled, and a Discord account. The bot must be added to a Discord server with the permission to manage roles. Delivery in quickshop requires a Minecraft server with the plugin installed.",
        ],
      },
      {
        id: "account",
        heading: "5. Account",
        body: [
          "The Account is created by signing in with Discord. The same Account works in quickpay and quickshop. The User is responsible for the security of their Discord account and API keys.",
          `${M}: the minimum age of Users and the rules for persons without full legal capacity.`,
          "Before starting to sell (connecting Stripe, creating a shop, a website with payment buttons or receiving payments of a Discord server) and before buying Pro, the User accepts the current version of the Terms, the Seller terms and the Data processing agreement. When the version of these documents changes, the Services ask for acceptance again before the next such action. Reading data, exporting data and deleting the Account never require acceptance.",
        ],
      },
      {
        id: "rules",
        heading: "6. Rules of use",
        body: [
          "It is forbidden to provide unlawful content, to sell products that break the law, Discord's terms, Stripe's rules or the game's rules, and to disrupt the Services, including circumventing limits and safeguards.",
          `${M}: rules and procedure for suspending or blocking Accounts and shops after a breach.`,
        ],
      },
      {
        id: "pro",
        heading: "7. Pro subscription",
        body: [
          "Pro is a monthly subscription paid through Stripe to the Provider. The price is shown before payment. The subscription can be cancelled in the Stripe billing portal; cancellation takes effect at the end of the paid period. The Pro plan is shared by quickpay and quickshop.",
          `${M}: the consumer right of withdrawal, refunds for an unused period and the sales documents issued for Pro.`,
        ],
      },
      {
        id: "complaints",
        heading: "8. Complaints",
        body: [
          "Complaints about the Services can be sent to business@kotelek.dev or in writing to the Provider's address. A complaint should describe the problem and include contact details. Complaints about a product bought from a Seller go to the Seller.",
          `${M}: the deadline for handling complaints and out of court dispute resolution.`,
        ],
      },
      {
        id: "liability",
        heading: "9. Liability",
        body: [`${M}: the scope of the Provider's liability must be agreed with a lawyer; this draft contains no limitation or exclusion of liability.`],
      },
      {
        id: "termination",
        heading: "10. Ending use and deleting the Account",
        body: [
          "The User can delete the Account in the dashboard at any time. Deletion waits while matters involving other people's money must be settled first (receiving payments of a Discord server with the bot, existing shops, an active Pro subscription, open disputes, pending withdrawals).",
          "Deleting the Account ends access and removes contact data and the Discord links. The history of sales, orders, refunds and disputes and the acceptance records are not deleted: they remain, without the Seller's contact data, as records of billing and of the contracts concluded. The Privacy policy has the details.",
          `${M}: the retention period of these records.`,
        ],
      },
      {
        id: "changes",
        heading: "11. Changes to the Terms",
        body: [
          "Every version of the Terms has a version identifier and a date.",
          `${M}: how and how far in advance changes are announced and the consequences of not accepting a new version.`,
        ],
      },
      {
        id: "law",
        heading: "12. Governing law",
        body: [
          "These Terms are governed by Polish law.",
          `${M}: the protection of consumers from other countries and the competent court.`,
        ],
      },
    ],
  },

  seller_terms: {
    title: "Seller terms",
    summary: "Who sells, how payments, fees, payouts, refunds and disputes work and what a seller owes buyers.",
    sections: [
      {
        id: "scope",
        heading: "1. Scope",
        body: [
          "These terms apply to Users who sell through quickpay (payment buttons on websites, the Discord bot) or through quickshop (shops). They supplement the Terms. The Provider is Karolina Kotecka (details in the Terms); \"quick systems\" is a brand name, not a legal entity.",
        ],
      },
      {
        id: "merchant",
        heading: "2. The Seller is the party to the sale",
        body: [
          "The Seller is the party to the sale (merchant of record). The Buyer's payment is a direct charge on the Seller's Stripe account. The Provider is not a party to the sale, does not receive Buyers' money and does not hold it.",
          "The Seller is responsible for the product, its description, price, delivery, complaints, consumer rights, taxes and sales documents.",
        ],
      },
      {
        id: "stripe",
        heading: "3. Stripe account",
        body: [
          "Selling requires connecting a Stripe account (Stripe Connect). Stripe verifies the Seller in its own form, and the Seller enters into an agreement with Stripe on Stripe's terms. Stripe's payment processing fees are charged to the Seller's account.",
        ],
      },
      {
        id: "fees",
        heading: "4. Platform fee",
        body: [
          "On every payment Stripe collects a platform fee (application fee) for the Provider, calculated as a percentage of the payment amount. Default configuration of the services: 5% on the Basic plan and 0% on the Pro plan. The Provider may agree an individual rate with a Seller.",
          `${M}: the binding fee table and the Pro price in production (values may be set differently from the defaults), how fee changes are announced and how individual rates are agreed.`,
        ],
      },
      {
        id: "payouts",
        heading: "5. Payouts",
        body: [
          "Stripe pays out sales proceeds to the Seller's bank account on Stripe's schedule. The Provider does not make payouts. In quickpay the payee of a Discord server is the account that claimed its payments or accepted their handover; payments made earlier stay with the previous payee.",
          "Historical balances and withdrawals from the previous version of the services are shown read only.",
          `${M}: whether historical balances (users.balance) and withdrawals are still owed and how they will be settled.`,
        ],
      },
      {
        id: "refunds",
        heading: "6. Refunds",
        body: [
          "The Seller issues refunds. A refund issued from the quickpay or quickshop dashboard also returns the matching part of the platform fee. After a refund the delivery is reversed: the bot removes the granted role, and a quickshop order is not delivered if it has not been delivered yet.",
          `${M}: rules for returning the platform fee when a refund is issued directly in the Stripe dashboard.`,
        ],
      },
      {
        id: "disputes",
        heading: "7. Payment disputes (chargebacks)",
        body: [
          "The Services record disputes reported by Stripe:",
          [
            "an opened dispute marks the sale as disputed and holds deliveries that have not been made yet until the dispute closes,",
            "a dispute lost by the Seller is treated like a refund: the delivery is reversed in the same way as after a refund,",
            "a dispute won by the Seller reverses nothing, and a held delivery is released.",
          ],
          "The Seller responds to a dispute in the Stripe dashboard. Stripe debits the disputed amount and dispute fees under the Seller's agreement with Stripe.",
          `${M}: whether the platform fee is returned when a dispute is lost.`,
        ],
      },
      {
        id: "duties",
        heading: "8. The Seller's duties toward Buyers",
        body: [
          [
            "giving Buyers the information required by law, including the Seller's details, the price and refund rules,",
            "honouring consumer rights, including the rules on digital content and digital services,",
            "handling complaints about products,",
            "selling only products that comply with the law, Stripe's rules, Discord's terms and the game's rules,",
            "settling taxes and issuing sales documents,",
            "processing Buyers' data lawfully as their controller (Data processing agreement).",
          ],
        ],
      },
      {
        id: "buyer_data",
        heading: "9. Buyers' data",
        body: [
          "The Seller receives their Buyers' data in the dashboard, exports, webhooks, Discord notifications and through the Minecraft plugin. The Seller is the controller of that data, and the Provider processes it on the Seller's behalf under the Data processing agreement.",
        ],
      },
      {
        id: "closing",
        heading: "10. Ending sales",
        body: [
          "The Seller can stop selling at any time. Account deletion waits while matters involving other people's money must be settled first (receiving payments of a Discord server with the bot, existing shops, open disputes, pending withdrawals, an active Pro subscription). Sales records remain after the Account is deleted.",
          `${M}: rules for the Provider suspending a Seller and the notice period.`,
        ],
      },
    ],
  },

  cookies: {
    title: "Cookie policy",
    summary: "Cookies, browser storage, analytics and external resources used by quickpay and quickshop.",
    sections: [
      {
        id: "essential",
        heading: "1. Essential cookies",
        body: [
          [
            "next-auth.session-token (over HTTPS: __Secure-next-auth.session-token): keeps you signed in; the session is stored in the database, at most 30 days,",
            "next-auth.csrf-token (over HTTPS: __Host-next-auth.csrf-token) and next-auth.callback-url (over HTTPS: __Secure-next-auth.callback-url): protection and flow of sign in, until the end of the browser session,",
            "next-auth.state, next-auth.pkce.code_verifier, next-auth.nonce (with the __Secure- prefix over HTTPS): only while signing in with Discord, at most 15 minutes,",
            "qs_github_oauth (quickshop, HttpOnly, only sent to /api/github): protects connecting a GitHub account for theme submissions against forged requests, at most 10 minutes, removed after the connection,",
            "qp_admin (quickpay) and qs_admin (quickshop): access to the admin panel, only for the operators of the services, 8 hours.",
          ],
          "These cookies are essential for the services to work and do not require consent.",
        ],
      },
      {
        id: "storage",
        heading: "2. Browser storage (localStorage)",
        body: [
          [
            "qp-cookie-consent and qs-cookie-consent: remembering that the cookie notice was closed,",
            "qp-cookie-choice and qs-cookie-choice: remembering the analytics choice together with the policy version,",
            "qp-migration-notice-dismissed (quickpay): remembering that a dashboard notice was closed.",
          ],
          "The entries remain until browser data is cleared.",
        ],
      },
      {
        id: "analytics",
        heading: "3. Analytics (Vercel Analytics)",
        body: [
          "Both services use Vercel Analytics for visit statistics (for example page address, referrer, country, device type). The analytics script loads only after you click \"Accept analytics\" in the banner. If you reject, analytics does not load. You can change your choice at any time with the \"Cookie settings\" button on this page.",
          `${M}: whether consent is legally required for Vercel Analytics in the configuration used (question for a lawyer).`,
        ],
      },
      {
        id: "third_party",
        heading: "4. External resources",
        body: [
          [
            "Stripe: Stripe Checkout payment pages and the embedded payment form (js.stripe.com) in quickpay buttons on sellers' websites; Stripe uses its own cookies under its own policy,",
            "Google Fonts (quickshop): the browser downloads fonts from fonts.googleapis.com and fonts.gstatic.com, which reveals the IP address to Google,",
            "mc-heads.net (quickshop storefronts): the browser downloads character avatars, passing the player's nickname in the address, which reveals the IP address to that service,",
            "Discord: images (avatars, server icons) from cdn.discordapp.com in the quickpay dashboard.",
          ],
          `${M}: the terms and location of processing by mc-heads.net and whether external resources should load only after consent.`,
        ],
      },
      {
        id: "control",
        heading: "5. Managing cookies",
        body: [
          "Cookies and browser storage can be deleted in the browser settings. Deleting essential cookies signs you out.",
        ],
      },
    ],
  },

  dpa: {
    title: "Data processing agreement",
    summary: "Agreement between the Seller (controller of Buyers' data) and the Provider (processor).",
    sections: [
      {
        id: "parties",
        heading: "1. Parties",
        body: [
          "Controller: the Seller who accepts this agreement in quickpay or quickshop.",
          "Processor: Karolina Kotecka, a natural person, ul. Szparagowa 1, 91-211 Łódź, Poland, e-mail: business@kotelek.dev, phone: +48 692 137 420. \"quick systems\" is a brand name, not a legal entity.",
          `${M}: the legal form of the processor's activity and registration data; whether acceptance in the service is a sufficient form for concluding this agreement (question for a lawyer).`,
        ],
      },
      {
        id: "subject",
        heading: "2. Subject matter, nature and purpose",
        body: [
          "The processor processes the Controller's Buyers' data only to handle the Controller's sales through the services: creating the payment in Stripe, recording the sale or order, delivering the product (Discord role, code, bot message, in game item through the plugin), notifications and webhooks for the Controller, purchase confirmation e-mails in quickshop and making the data available in the Controller's dashboard and exports.",
        ],
      },
      {
        id: "data",
        heading: "3. Types of data and categories of data subjects",
        body: [
          "Data subjects: the Controller's Buyers and members of Discord servers who use the bot on the Controller's server.",
          "Types of data: e-mail address, Discord user ID and username, in game nickname, purchased products, amounts, currencies, payment IDs, delivered codes and messages, delivery status, refunds and disputes.",
        ],
      },
      {
        id: "duration",
        heading: "4. Duration",
        body: [
          "The agreement applies for as long as the Controller uses the services. After it ends, sales data remains in billing records to the extent described in the Privacy policy.",
          `${M}: the retention period of Buyers' data after the agreement ends and the rules for deleting or returning it.`,
        ],
      },
      {
        id: "obligations",
        heading: "5. Obligations of the processor",
        body: [
          "The processor:",
          [
            "processes data only on the Controller's documented instructions, which are the sales configuration in the services and this agreement,",
            "ensures that persons authorised to process the data have committed to confidentiality,",
            "applies the security measures described in the Privacy policy,",
            "uses the sub-processors listed in point 6,",
            "assists the Controller with Buyers' rights and with security obligations,",
            "notifies the Controller of a personal data breach,",
            "makes available the information needed to demonstrate compliance with these obligations and allows audits.",
          ],
          `${M}: the deadline for breach notification, the rules and costs of audits and how instructions outside the service configuration are given.`,
        ],
      },
      {
        id: "subprocessors",
        heading: "6. Sub-processors",
        body: [
          [
            "Vercel: application hosting and logs,",
            "the provider of the PostgreSQL database server,",
            "the provider of the Discord bot server,",
            "the SMTP mail provider (purchase confirmations in quickshop).",
          ],
          "Stripe and Discord process Buyers' data as separate controllers under their own agreements with Buyers and the Controller.",
          `${M}: names and locations of the database, bot server and SMTP providers, the rules for announcing changes of sub-processors and the Controller's right to object, transfer mechanisms outside the EEA.`,
        ],
      },
      {
        id: "own_purposes",
        heading: "7. Processing for the Provider's own purposes",
        body: [
          "For the platform fee, billing, security and abuse prevention, handling payment disputes and the bot's /purchases command, the Provider processes Buyers' data as a separate controller under the Privacy policy.",
          `${M}: confirmation of the role split by a lawyer.`,
        ],
      },
    ],
  },
};
