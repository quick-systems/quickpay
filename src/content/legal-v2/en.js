import { OWNER } from "./owner.js";

const IDENTITY = `${OWNER.name}, place of residence and address: ${OWNER.address.en}, email: ${OWNER.email}, phone: ${OWNER.phone}`;
const CONTACT = `email ${OWNER.email}, phone ${OWNER.phone} or by post to: ${OWNER.address.en}`;
const BRAND = "\"quick systems\" is the brand under which the services run. It is not a company, a partnership or a registered business.";
const FORM = "The Provider runs an unregistered activity within the meaning of Article 5 of the Polish Entrepreneurs' Law of 6 March 2018 and has no entry in CEIDG, no NIP number issued for this activity and no REGON number.";
const RETENTION_YEARS = "6 years from the end of the calendar year in which the event took place";
const VAT = "The Provider is exempt from VAT under Article 113(1) of the Polish VAT Act of 11 March 2004, so no VAT is added to plan prices or platform fees, and bills are issued without VAT.";

export const en = {
  privacy: {
    title: "Privacy policy",
    summary: "What data we process in quickpay, in the quickpay Discord bot and in quickshop, why, who receives it and how long we keep it.",
    sections: [
      {
        id: "scope",
        heading: "1. Scope",
        body: [
          "This policy covers the services run under the quick systems brand:",
          [
            "quickpay: the service at https://quickpay.kotelek.dev (payment buttons on sellers' websites and the seller dashboard) and the quickpay Discord bot (selling roles and codes on Discord servers),",
            "quickshop: the service at https://quickshop.kotelek.dev (shops for Minecraft servers, public shop storefronts and the Minecraft plugin that delivers orders).",
          ],
          "Both services use one database and one user account. Signing in with Discord to quickpay or to quickshop uses the same account. Data export and account deletion cover both services.",
        ],
      },
      {
        id: "controller",
        heading: "2. Controller",
        body: [
          `The controller of your personal data is ${IDENTITY}. The controller runs and maintains the services herself, is the party to the contracts with users and owns the platform account at Stripe.`,
          `Contact for personal data matters: ${CONTACT}.`,
          "The controller has not appointed a data protection officer. Article 37 GDPR does not require one, because the controller's core activities do not consist of regular and systematic monitoring of people on a large scale or of large scale processing of special categories of data or data relating to criminal convictions.",
          BRAND,
        ],
      },
      {
        id: "account_data",
        heading: "3. Account holders (sellers and team members)",
        body: [
          "The data comes from you, from Discord (OAuth sign in) and from Stripe:",
          [
            "from Discord: user ID, display name, username, avatar URL, email address; in quickpay also the list of your Discord servers and your permissions on them (scopes identify, email, guilds, guilds.members.read), in quickshop the scopes identify and email,",
            "Discord access and refresh tokens and the sign in session record,",
            "service configuration: shops, products, categories, promo codes, vouchers, game server addresses, websites with payment buttons, webhook URLs, Discord server settings, the history of Discord server payout handovers,",
            "Minecraft plugin API keys (with a label and the time of last use),",
            "billing data: connected Stripe account ID, Stripe customer and subscription IDs and the subscription status, plan (Free, Pro or Network), individual fee rate, history of sales, orders, refunds and disputes,",
            "the billing customer at Stripe: the Account's display name and email address, and after a plan purchase or a change in the Stripe billing portal also your name, billing address and, if you provide them, company name and tax ID; the subscription currency, plan bills, monthly summary bills for platform fees and their credit notes; this data is stored at Stripe on the platform account,",
            "images uploaded to quickshop (shop logo, product and category icons); file names contain the account ID,",
            "shop team invitations (the invitee's email address or Discord username) and team memberships,",
            "shop theme drafts made in the quickshop theme editor and, if you connect a GitHub account, your GitHub login and account ID, the granted scopes, an encrypted GitHub access token, theme submissions (a copy of the submitted theme, the validation result, the pull request number, URL and state, the fork and branch name) and the submission event log,",
            "the record of accepting the terms, the seller terms and the data processing agreement (document, version, time of acceptance, no IP address).",
          ],
          "We do not process payment card data. Card data and the data needed to verify a seller are collected and processed by Stripe.",
          "Theme submissions (quickshop): connecting a GitHub account is optional and is used only to submit themes to the public repository quick-systems/quickshop-themes. You sign in at GitHub (OAuth, scope public_repo). We store the GitHub access token encrypted, decrypt it only on the server right before calling GitHub, and never show it in the dashboard or in the data export. When you submit, the service creates on your GitHub account, on your behalf, a fork of the themes repository, a branch with the theme files and a pull request; your GitHub login is recorded as the theme author. The fork, the pull request and its content are public on GitHub and subject to GitHub's rules. A theme administrator reviews the submission; a theme is published only after that review. You can disconnect in your account settings: we then delete the token and try to revoke access at GitHub.",
        ],
      },
      {
        id: "admin_log",
        heading: "4. Theme administrators and the admin action log",
        body: [
          "Accounts with the theme administrator role can review, approve, reject and publish theme submissions and manage theme names. For such an account we record the role, when it was granted and which account granted it.",
          "Every action of a theme administrator is recorded in the admin action log: the administrator's account ID, the service, the type of action, the ID of the submission, theme or theme name it concerns, the details of the action (for example the status change, the reason given, the account IDs of the previous and new owner of a theme name) and the time. Entries also indirectly concern the author of the reviewed theme.",
          "The log exists for the security of the services and the accountability of administrators' actions, including the ability to resolve disputes about publishing a theme. The legal basis is the controller's legitimate interest (Article 6(1)(f) GDPR). The database does not allow entries to be changed or deleted in normal operation, so that the log can be trusted.",
          "Deleting an account does not delete log entries. We keep them for the period stated in section 10, because they are needed to establish, exercise or defend legal claims (Article 17(3)(e) GDPR). You may object; we will consider your objection by weighing your situation against the purpose of the log.",
        ],
      },
      {
        id: "buyer_data",
        heading: "5. Buyers",
        body: [
          "Buyers do not need an account. Depending on the sales channel we process:",
          [
            "quickpay payment button on a seller's website: email address entered in Stripe Checkout, product, amount, currency, payment ID, date, refund and dispute,",
            "purchase through the quickpay bot: Discord user ID and username, server, product, amount, currency, payment ID, the role granted and when it expires, the code or message delivered, delivery status, email address from Stripe Checkout, refund and dispute,",
            "purchase in quickshop: in-game nickname, email address from Stripe Checkout, the items bought and the commands for the game server, amount, currency, payment ID, delivery status, voucher used, refund and dispute,",
            "a tip or a pay what you want payment through quickpay: also the display name (at most 40 characters) and the message (at most 300 characters) the supporter may enter; both are optional.",
          ],
          "The payment is made on the seller's Stripe account. The seller is the party to the sale. Section 8 explains how roles are split between the seller and the controller.",
        ],
      },
      {
        id: "discord_members",
        heading: "6. Discord server members and visitors",
        body: [
          "When you use the quickpay bot's commands on a Discord server, we process your Discord user ID and username, the server, the product and discount code you chose and a payment link tied to your ID. The bot only uses the Guilds intent and does not read message content. The bot sends buyers and sellers direct messages about purchases, deliveries, refunds and payouts; messages waiting to be sent are stored in the database.",
          "In the seller's channel the bot may post that a given user started a payment.",
          "Visitors to the services' pages: IP address and request data in the Vercel hosting logs, rate limiting entries, Vercel Analytics statistics only after consent, and the browser storage entries described in the cookie policy.",
        ],
      },
      {
        id: "purposes",
        heading: "7. Purposes and legal bases",
        body: [
          "We process data for the following purposes:",
          [
            "creating and running the account, Discord sign in, providing quickpay and quickshop, account related emails and bot messages: performance of a contract (Article 6(1)(b) GDPR),",
            "handling sellers' sales (payment, recording the sale, delivering a role, code or in-game item, the quickshop purchase confirmation email, making data available to the seller): on the seller's behalf under the data processing agreement; the legal basis is determined by the seller as controller,",
            "showing a supporter's display name and message on the seller's tip alerts and stream overlays: on the seller's behalf under the data processing agreement; the legal basis is determined by the seller as controller,",
            "the Pro and Network plans (purchase, renewal, plan changes, cancellation and billing through Stripe), plan bills and monthly summary bills for platform fees: performance of a contract (Article 6(1)(b) GDPR),",
            "records of the income from platform fees and from the Pro and Network plans and tax obligations: legal obligation (Article 6(1)(c) GDPR together with tax law),",
            "records of sales on which a fee was charged, refunds, payment disputes, establishing, exercising and defending legal claims: legitimate interest (Article 6(1)(f) GDPR),",
            "security, rate limiting, abuse prevention, the admin action log: legitimate interest (Article 6(1)(f) GDPR),",
            "Vercel Analytics visit statistics: consent given in the cookie banner (Article 6(1)(a) GDPR and Article 399 of the Polish Electronic Communications Law); analytics does not load without consent,",
            "connecting a GitHub account, submitting themes (creating a fork, branch and pull request on the user's behalf) and reviewing submissions: performance of a contract (Article 6(1)(b) GDPR),",
            "recording acceptance of documents: legitimate interest in proving that a contract was concluded and which terms were accepted (Article 6(1)(f) GDPR); handling your rights: legal obligation (Article 6(1)(c) GDPR together with Articles 12 to 22 GDPR).",
          ],
          "We do not send marketing messages, do not sell data, do not profile users and do not take decisions based solely on automated processing that produce legal effects for you.",
          "Providing data is voluntary, but without Discord sign in no account can be created, and without payment data no purchase can be made.",
        ],
      },
      {
        id: "seller_role",
        heading: "8. Sellers and their buyers' data",
        body: [
          "A seller sells their own products and is the party to the sale (merchant of record). For their buyers' data the seller is the controller: the seller decides what to sell, to whom and on which terms. The operator of the services processes that data on the seller's behalf under the data processing agreement, and for its own purposes (platform fee, billing records, security, disputes, the /purchases bot command) as a separate controller.",
          "The seller receives buyers' data in the dashboard and exports (email address, and in quickshop also the nickname), in webhooks sent to the URL the seller sets (quickpay, including the buyer's email address), in notifications in the seller's Discord channel (including the Discord username) and through the Minecraft plugin (nickname and commands to run). Shop team members see the shop's orders.",
          "A quickshop public storefront may show the nicknames of the five buyers who spent the most, with a character avatar, if the seller chose a theme with that section. The seller decides to publish this list and is responsible for its legal basis; the operator of the services displays it on the seller's behalf. Our server fetches the avatar from mc-heads.net using the nickname, so the visitor's browser does not connect to mc-heads.net or minotar.net.",
          "A supporter who tips through quickpay may give a display name and a message. Both are optional; without a name the tip shows as anonymous. They are shown publicly on the seller's behalf: in the seller's tip alert overlay for 24 hours after the payment, in a post in the seller's Discord channel if the seller set one up, and in the seller's dashboard. Stream overlays and goal widgets embedded by the seller (for example in OBS) show them to the seller's audience; goal widgets themselves show only the total and the number of supporters. Links are refused and offensive words are masked. The seller can hide a message at any time, after which it is no longer shown on alerts or overlays; a post already sent to a Discord channel stays there until the seller deletes it. The seller decides to show them and is responsible for the legal basis.",
        ],
      },
      {
        id: "recipients",
        heading: "9. Recipients and transfers outside the EEA",
        body: [
          "We share data only as far as needed to run the services:",
          [
            "Vercel (Vercel Inc.): application hosting, server logs and, after consent, Vercel Analytics; processes data on our behalf under its own terms,",
            "the controller's own server: the PostgreSQL database with all data stored by the services; the data is not passed to another entity there,",
            "Cloudflare R2 (Cloudflare, Inc.): storage of quickshop images, which browsers load directly from the storage address; processes data on our behalf under its own terms,",
            "Purelymail (purelymail.com): sending quickshop emails over SMTP (purchase confirmations, invitations, welcome, data export, account deletion, refund and dispute notifications); processes data on our behalf under its own terms,",
            "Stripe: payments, seller accounts, Pro and Network plan subscriptions, the billing portal and the bills for plans and fees; Stripe processes payment data and sellers' verification data as a separate controller under its own rules,",
            "Discord: OAuth sign in, the bot, messages to buyers and sellers, granting roles, notifications in sellers' channels; Discord acts as a separate controller under its own rules,",
            "GitHub: GitHub account connection (OAuth), theme submissions and fetching published themes; the author's login, the fork and the pull request are public on GitHub; GitHub acts as a separate controller under its own rules,",
            "mc-heads.net and, as a fallback, minotar.net: our server sends the player nickname from the buyer list to fetch the character avatar; the visitor's IP address is not sent,",
            "sellers: their buyers' data (section 8),",
            "public authorities: only where the law requires it.",
          ],
          "Supporting services without account data: api.mcsrvstat.us (checking a game server's status from its address) and api.frankfurter.app (exchange rates). Resources loaded in the browser are described in the cookie policy.",
          "Vercel, Cloudflare, Stripe, Discord, GitHub and Purelymail are based or also process data outside the European Economic Area, in particular in the United States. Such transfers rely on the mechanism each provider uses in its terms, in particular the European Commission's adequacy decision for the EU-US Data Privacy Framework (for providers that are certified) or the standard contractual clauses adopted by the European Commission. We will share information about these safeguards on request sent to the contact address.",
        ],
      },
      {
        id: "retention",
        heading: "10. Retention",
        body: [
          "We keep data for the following periods:",
          [
            "sign in sessions: until sign out, at most 30 days; deleted at once when the account is deleted,",
            "payment links created by the bot: deleted 30 days after the link expires,",
            "rate limiting entries (IP address or a shortened form of it, identifiers): deleted periodically, about 1 hour after the end of the limit window,",
            "the bot's local state on its server: records of granted roles up to 30 days, notice records up to 7 days, the queue of role removal retries up to 30 days (entries that can no longer be matched to a sale up to 60 days),",
            "bot messages stored in the database: like the sales records they relate to; deleted earlier when the person they are addressed to deletes their account,",
            "supporters' display names and messages: like the sales records they belong to; a hidden message is kept with the sale but no longer shown,",
            "account data: until the account is deleted; on deletion it is removed or replaced with a technical identifier (section 12),",
            "the GitHub connection (login, scopes, encrypted token): until you disconnect or delete the account; theme drafts: until you delete them or the account,",
            `theme submissions and their event log: while the theme is published in the gallery and then ${RETENTION_YEARS}; the fork and the pull request stay on your GitHub account and in the public history of the themes repository,`,
            `records of sales, orders, refunds, disputes, fees and the Pro and Network plans (including bills and their credit notes), the payout handover history, acceptance records, the account deletion log and the admin action log: ${RETENTION_YEARS}; this period covers the limitation of tax liabilities and civil claims, and if a dispute is pending we keep the data until it ends,`,
            "hosting logs and Vercel Analytics data: for the period Vercel sets for these services.",
          ],
          "When these periods end we delete or anonymise the data.",
        ],
      },
      {
        id: "rights",
        heading: "11. Your rights",
        body: [
          "You have the right to access your data and receive a copy, to rectification, erasure, restriction of processing and data portability, to object to processing based on legitimate interest, and to withdraw consent at any time (without affecting processing before withdrawal).",
          "You have the right to lodge a complaint with the President of the Polish Personal Data Protection Office (Prezes Urzędu Ochrony Danych Osobowych, ul. Stawki 2, 00-193 Warszawa).",
          `Send requests to ${OWNER.email}. We reply without undue delay and within one month at the latest. We may ask you to confirm your identity, for example by signing in to the account or by replying from the email address the request concerns. A buyer's request about data for which the seller is the controller will be passed to the seller, and we will help the seller handle it.`,
          "A buyer who bought through the bot can see their purchases on a server with the /purchases command.",
        ],
      },
      {
        id: "export_deletion",
        heading: "12. Data export and account deletion",
        body: [
          "Export: in quickpay a JSON file downloaded from the account page (plus a CSV export of sales), in quickshop a JSON file emailed to the account's address (at most twice per hour). The export covers data from both services, including acceptance records, theme drafts and submissions and the login of a connected GitHub account (without the token).",
          "You delete your account yourself in the quickpay or quickshop dashboard. Deletion is held while matters involving other people's money must be closed: receiving payments for a Discord server with the bot, existing shops, an active Pro or Network plan, role subscriptions that members still pay for, open payment disputes and pending payouts. Subscriptions you pay for as a member are not cancelled by deleting your account; cancel them with /subscriptions in the server.",
          "After deletion we delete the sessions, the Discord link with its tokens (and revoke access at Discord where possible), the GitHub connection with its token (and revoke access at GitHub where possible), theme drafts, API keys, team memberships and invitations and the bot messages addressed to you; we remove the websites' domains, addresses and webhooks; we remove the name, avatar and username, and replace the email address with a technical address.",
          "We keep the account record in a technical form (without contact data), the Stripe identifiers, the records of sales and orders (including buyers' data in those records), the deletion log, the acceptance records, theme submissions with their event log and admin action log entries. We keep this data only for the purposes and periods described in sections 7 and 10.",
        ],
      },
      {
        id: "cookies",
        heading: "13. Cookies and browser storage",
        body: [
          "Cookies, browser storage, analytics and external resources are described in the cookie policy.",
        ],
      },
      {
        id: "security",
        heading: "14. Security",
        body: [
          "Among other things we use HTTPS, server side sessions, encryption of GitHub tokens, Stripe webhook signature checks, signatures on webhooks sent to sellers, cross site request protection, rate limiting and the admin action log.",
        ],
      },
      {
        id: "age",
        heading: "15. Age of users",
        body: [
          "Accounts are created through Discord, which sets its own minimum age. Selling requires a Stripe account, which is subject to Stripe's requirements, including on age. A person under 16 may consent to analytics only with the consent of a parent or guardian. If we learn that we process a child's data without the required consent, we will delete it unless the law requires us to keep it.",
        ],
      },
      {
        id: "changes",
        heading: "16. Changes to this policy",
        body: [
          "Every version of the policy has a version identifier and a date. We announce significant changes in the services before they take effect. Earlier versions are available on request sent to the contact address.",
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
        body: [
          `The provider of the Services and the party to the contracts concluded through them is ${IDENTITY}.`,
          FORM,
          BRAND,
        ],
      },
      {
        id: "definitions",
        heading: "2. Definitions",
        body: [
          [
            "Services: quickpay (https://quickpay.kotelek.dev with the quickpay Discord bot) and quickshop (https://quickshop.kotelek.dev with the public shop storefronts and the Minecraft plugin),",
            "User: a person who uses the Services, in particular an account holder,",
            "Seller: a User who sells their own products through the Services,",
            "Buyer: a person who pays a Seller through the Services; a Buyer does not need an account,",
            "Consumer: a consumer within the meaning of Article 22¹ of the Polish Civil Code; the provisions on Consumers also apply to a natural person concluding a contract directly related to their business when the contract is not of a professional nature for them (Article 38a of the Polish Consumer Rights Act),",
            "Account: a User's shared account in quickpay and quickshop, created by signing in with Discord.",
          ],
        ],
      },
      {
        id: "services",
        heading: "3. Services",
        body: [
          "The Provider offers the following services by electronic means:",
          [
            "the Account and dashboard (free of charge),",
            "quickpay: payment buttons on Sellers' websites, selling roles and codes on Discord servers through the bot, notifications and webhooks for Sellers,",
            "quickshop: shops for Minecraft servers, public shop storefronts, order delivery through the Minecraft plugin, shop teams, shop themes,",
            "the paid Pro and Network plans (monthly subscriptions): Pro lowers the platform fee, Network removes it and the quickshop shop limit, and both plans extend the quickshop features described in the price list.",
          ],
          "Without a subscription the Account is on the Free plan, which has no monthly charge. For a Seller, using the Services is paid only through the platform fee on sales, whose rate depends on the plan, and the optional Pro or Network subscription (seller terms and section 8).",
        ],
      },
      {
        id: "buyers",
        heading: "4. Information for Buyers",
        body: [
          "When you buy through a quickpay button, the quickpay bot or a quickshop shop, you conclude a contract with the Seller, not with the Provider. The Provider gives the Seller the technology to sell, is not a party to the sale and does not receive your money: the payment goes to the Seller's Stripe account.",
          "The Seller is responsible for the product, its description, price, delivery, complaints, withdrawal and refunds. The Provider does not check whether a Seller is a trader. If the Seller is not a trader, consumer protection law does not apply to the contract between you and the Seller.",
          `If you cannot reach the Seller, or a product breaks the law or these terms, write to ${OWNER.email}.`,
        ],
      },
      {
        id: "requirements",
        heading: "5. Technical requirements",
        body: [
          "Using the Services requires a device with internet access, an up to date browser with JavaScript and cookies enabled, and a Discord account. The bot must be added to the Discord server with permission to manage roles. Delivery in quickshop requires a Minecraft server with the plugin installed.",
        ],
      },
      {
        id: "account",
        heading: "6. Account",
        body: [
          "The contract for the Account is concluded for an indefinite period when you first sign in with Discord. The same Account works in quickpay and quickshop. The User is responsible for the security of their Discord account and API keys.",
          "A minor may use the Services only as far as the law allows, and needs the consent of a legal representative to conclude contracts that require full legal capacity. Discord and Stripe apply their own age requirements.",
          "Before starting to sell (connecting Stripe, creating a shop, a website with payment buttons or receiving payments for a Discord server) the User accepts the current version of the terms, the seller terms and the data processing agreement, and before buying the Pro or Network plan or changing a paid plan, the current version of the terms and the seller terms. When the version of these documents changes, the Services ask for acceptance again before the next such action. Reading data, exporting data, cancelling a plan and deleting the Account never require acceptance.",
        ],
      },
      {
        id: "rules",
        heading: "7. Rules of use",
        body: [
          "It is forbidden to provide unlawful content, to sell products that break the law, Discord's terms, Stripe's rules or the game's rules, and to disrupt the Services, including by bypassing limits and safeguards.",
          "In case of a breach the Provider asks the User to remedy it. If the breach continues, the Provider may restrict or suspend the use of the feature concerned or terminate the contract, giving reasons to the Account's email address. Termination takes effect after a 30 day notice period, unless the law requires immediate action or the breach is serious or repeated; then it takes effect immediately. The User may respond to the reasons through the complaint procedure (section 9).",
        ],
      },
      {
        id: "pro",
        heading: "8. Pro and Network plans",
        body: [
          "Pro and Network are paid plans in the form of a monthly subscription paid through Stripe to the Provider. The plan is shared by quickpay and quickshop. Plan prices in PLN, EUR and USD, the fee rates and what each plan includes are shown in the price list on the Services' home pages and on the plan page in the Account settings.",
          "A paid plan is chosen in the Account settings by picking the payment currency (PLN, EUR or USD). The price and currency are shown on the Stripe payment page before payment. The plan applies once Stripe confirms the payment. The subscription renews automatically every month in the same currency and the fee is charged to the payment method provided until the subscription is cancelled. If Stripe fails to collect the fee for the next period, the Account is on the terms of the Free plan until it is paid.",
          "During the subscription the User can move from Pro to Network or from Network to Pro in the Account settings. Stripe prorates the change over the time left until the end of the current billing period; the Stripe page shows the resulting amount before the change is confirmed, and an additional charge is collected at once. A plan change does not change the subscription currency.",
          `The subscription can be cancelled at any time in the Stripe billing portal available in the Account settings; cancellation takes effect at the end of the paid period, after which the Account moves to the Free plan. The portal shows the payment history. For every plan payment, including an additional charge for a plan change, the Provider issues a bill in the subscription currency, available on the Account page. ${VAT}`,
          `A Consumer may withdraw from the Pro or Network subscription contract without giving reasons within 14 days of concluding it, by sending a statement to ${OWNER.email} or by post to the Provider's address. The model form in Annex 2 to the Polish Consumer Rights Act may be used but is not required. The Provider refunds the full amount paid for the first period, including any additional charge for a plan change, within 14 days of receiving the statement, using the same payment method, and the subscription ends.`,
        ],
      },
      {
        id: "complaints",
        heading: "9. Complaints and dispute resolution",
        body: [
          `Complaints about the Services, including a lack of conformity of the service with the contract, can be sent to ${OWNER.email} or by post to the Provider's address. A complaint should describe the problem and include contact details. The Provider replies within 14 days of receiving the complaint. A Consumer has the rights for lack of conformity of a digital service set out in the Polish Consumer Rights Act.`,
          "Complaints about a product bought from a Seller are directed by the Buyer to the Seller.",
          "A Consumer may use out of court complaint and redress procedures, for example the help of a municipal or district consumer ombudsman or of a regional inspectorate of the Trade Inspection; information is available at prawakonsumenta.uokik.gov.pl. The Provider has not committed to using a specific out of court dispute resolution body; it decides whether to take part in such a procedure case by case.",
        ],
      },
      {
        id: "liability",
        heading: "10. Liability",
        body: [
          "The Provider is liable for the proper performance of its services under the law. These terms do not exclude or limit any liability that the law does not allow to be excluded or limited, in particular towards Consumers.",
          "The Provider is not a party to contracts between Sellers and Buyers and is not liable for their performance. The Provider is not liable for the operation of Stripe, Discord, GitHub and game servers, which it does not control, to the extent an outage or error does not result from its own act or omission.",
        ],
      },
      {
        id: "termination",
        heading: "11. Ending use and deleting the Account",
        body: [
          "The User may delete the Account in the dashboard at any time, which terminates the contract with immediate effect. Deletion is held while matters involving other people's money must be closed (receiving payments for a Discord server with the bot, existing shops, an active Pro or Network plan, open disputes, pending payouts).",
          `Deleting the Account ends access and removes contact data and the links to Discord. The history of sales, orders, refunds and disputes and the acceptance records are not deleted: they remain, without the Seller's contact data, as records of billing and of the contracts concluded, for ${RETENTION_YEARS}. The privacy policy has the details.`,
        ],
      },
      {
        id: "changes",
        heading: "12. Changes to these terms",
        body: [
          "Every version of the terms has a version identifier and a date. The Provider may change the terms for important reasons, in particular changes in the law, changes to the services, changes to Stripe's or Discord's rules or the need to improve security.",
          "The Provider announces a change in the Services and to the Account's email address at least 15 days before it takes effect, unless the change is required by law or only concerns new features. A User who does not accept the change may delete the Account before that day. Before the next selling action or the purchase or change of a paid plan the Services ask for acceptance of the new version.",
        ],
      },
      {
        id: "law",
        heading: "13. Governing law",
        body: [
          "These terms are governed by Polish law. This choice of law does not deprive a Consumer of the protection given by the mandatory provisions of the country of their habitual residence. Disputes are decided by the courts that have jurisdiction under the general rules.",
        ],
      },
    ],
  },

  seller_terms: {
    title: "Seller terms",
    summary: "Who sells, how payments, plans, fees, payouts, refunds and disputes work, and what the seller owes buyers.",
    sections: [
      {
        id: "scope",
        heading: "1. Scope",
        body: [
          `These terms apply to Users who sell through quickpay (payment buttons on websites, the Discord bot) or through quickshop (shops). They supplement the terms of service. The provider and the party to these terms is ${IDENTITY}. ${FORM} "quick systems" is a brand, not a legal entity.`,
        ],
      },
      {
        id: "merchant",
        heading: "2. The Seller is the party to the sale",
        body: [
          "The Seller is the party to the sale (merchant of record). The Buyer's payment is a direct charge on the Seller's Stripe account. The Provider is not a party to the sale and does not receive or hold Buyers' money.",
          "The Seller is responsible for the product, its description, price, delivery, complaints, consumer rights, taxes and sales documents.",
        ],
      },
      {
        id: "stripe",
        heading: "3. Stripe account",
        body: [
          "Selling requires connecting a Stripe account (Stripe Connect). Stripe verifies the Seller in its own form, the Seller enters into a contract with Stripe on Stripe's terms and has access to the full Stripe Dashboard. Stripe's payment processing fees are taken from the Seller's account.",
        ],
      },
      {
        id: "fees",
        heading: "4. Plans and platform fee",
        body: [
          "The Seller pays the Provider only the platform fee on sales and, if the Seller chooses the Pro or Network plan, the monthly subscription fee under section 8 of the terms of service. The Free plan has no monthly charge.",
          "On Buyers' payments Stripe collects a platform fee (application fee) for the Provider, calculated as a percentage of the payment amount at the rate that applies to the Account when the payment is started. The rate depends on the plan: the Free plan has the standard rate, the Pro plan a reduced rate, and on the Network plan no platform fee is charged. The rates are shown in the Services' price list, and the rate that applies to the Account is shown in the quickpay and quickshop dashboards.",
          "The Provider may agree an individual rate with a Seller by email; it applies from the day stated in that agreement and replaces the plan's rate whichever plan the Seller is on, also after a plan change.",
          `The platform fee is taken at the time of payment and is not paid separately. After the end of each month in which fees were collected, the Provider issues the Seller a summary bill listing them, one for each currency, marked as paid; fees refunded before it is issued are left out. The bills are available on the Account page. ${VAT}`,
          "The Provider announces a change of the fee rates or of the Pro and Network prices in the Services and to the Account's email address at least 15 days in advance. A new rate applies to payments started after the day of the change.",
        ],
      },
      {
        id: "payouts",
        heading: "5. Payouts",
        body: [
          "Stripe pays out the proceeds to the Seller's bank account on Stripe's schedule. The Provider does not make payouts. In quickpay the recipient of a Discord server's payments is the account that claimed them or accepted their handover; payments made earlier stay with the previous recipient.",
          `Historical balances and payouts from the previous version of the services are shown read only. A Seller may contact the Provider about such a balance: ${OWNER.email}.`,
        ],
      },
      {
        id: "refunds",
        heading: "6. Refunds",
        body: [
          "The Seller issues refunds. A refund issued from the quickpay or quickshop dashboard covers the whole amount of the payment not refunded yet and also returns to the Seller the platform fee taken on that amount. After a refund the delivery is reversed: the bot removes the granted role, and a quickshop order is not delivered if it has not been delivered yet.",
          "A refund issued directly in the Stripe Dashboard does not refund the platform fee automatically. The Seller may ask the Provider to refund it through the complaint procedure.",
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
          "The Seller responds to the dispute in the Stripe Dashboard. Stripe takes the disputed amount and dispute fees under the Seller's contract with Stripe. A lost dispute does not refund the platform fee automatically.",
        ],
      },
      {
        id: "duties",
        heading: "8. The Seller's duties to Buyers",
        body: [
          [
            "giving Buyers the information the law requires, including the Seller's details, the price, the refund policy and the right of withdrawal,",
            "honouring consumer rights, including the duties for digital content and digital services; the Services deliver products automatically right after payment but do not collect, on the Seller's behalf, the Buyer's request for immediate delivery and acknowledgement of losing the right of withdrawal (Article 38(1) points 1 and 13 of the Polish Consumer Rights Act), so a Seller who wants to rely on it must obtain it themselves, and otherwise honours a withdrawal within 14 days and issues the refund,",
            "handling complaints about products,",
            "selling only products that comply with the law, Stripe's rules, Discord's terms and the game's rules,",
            "settling taxes and issuing sales documents,",
            "processing Buyers' data lawfully as their controller (data processing agreement), including having a legal basis for the public buyer list if the Seller has enabled it.",
          ],
        ],
      },
      {
        id: "buyer_data",
        heading: "9. Buyers' data",
        body: [
          "The Seller receives their Buyers' data in the dashboard, exports, webhooks, Discord notifications and through the Minecraft plugin. For that data the Seller is the controller, and the Provider processes it on the Seller's behalf under the data processing agreement.",
        ],
      },
      {
        id: "closing",
        heading: "10. Stopping sales",
        body: [
          "The Seller may stop selling at any time. Account deletion is held while matters involving other people's money must be closed (receiving payments for a Discord server with the bot, existing shops, open disputes, pending payouts, an active Pro or Network plan). Sales records remain after the Account is deleted.",
          "The Provider may restrict, suspend or end a Seller's sales only under section 7 of the terms of service, with reasons sent to the Account's email address and a 30 day notice period, except in the cases described there as requiring immediate action.",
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
            "next-auth.csrf-token (over HTTPS: __Host-next-auth.csrf-token) and next-auth.callback-url (over HTTPS: __Secure-next-auth.callback-url): protection and flow of sign in, until the browser session ends,",
            "next-auth.state, next-auth.pkce.code_verifier, next-auth.nonce (with the __Secure- prefix over HTTPS): only during Discord sign in, at most 15 minutes,",
            "qs_github_oauth (quickshop, HttpOnly, sent only to /api/github): protects connecting a GitHub account for theme submissions against forged requests, at most 10 minutes, deleted after connecting,",
            "__Host-qp_admin (quickpay) and qs_admin (quickshop): access to the admin panel, only for running the services, 8 hours.",
          ],
          "These cookies are strictly necessary to provide the service you ask for and do not require consent (Article 399(3) of the Polish Electronic Communications Law).",
        ],
      },
      {
        id: "storage",
        heading: "2. Browser storage (localStorage)",
        body: [
          [
            "qp-cookie-consent and qs-cookie-consent: remembers that you closed the cookie notice,",
            "qp-cookie-choice and qs-cookie-choice: remembers your analytics choice with the version of this policy and the time of the choice,",
            "qp-migration-notice-dismissed (quickpay): remembers that you closed a dashboard notice,",
            "qp_lang (quickpay): a cookie that remembers the language you picked for the quickpay site and dashboard; it expires after one year.",
          ],
          "Unless stated otherwise, these entries stay until you clear your browser data. They only remember your choices and do not require consent.",
        ],
      },
      {
        id: "referral",
        heading: "3. Referral cookie",
        body: [
          [
            "qp_ref_<website ID> (quickpay, first party): set by the quickpay checkout script on a seller's website or on a quickpay product page when you arrive through an affiliate link (an address with ?ref=CODE). It stores the affiliate code and the time of that visit, so a purchase you make later on the same website is attributed to that affiliate. It lasts as many days as the seller's referral window, 30 days unless the seller set between 1 and 365 days, and an earlier link is kept until it expires.",
          ],
          "The cookie is only read by the quickpay checkout on the same website. It holds no account, payment or contact data and is not used for profiling, advertising or tracking you across websites. If you delete it, a later purchase is simply not attributed to an affiliate.",
        ],
      },
      {
        id: "analytics",
        heading: "4. Analytics (Vercel Analytics)",
        body: [
          "Both services may use Vercel Analytics for visit statistics (for example page address, referrer, country, browser and device type). We treat this tool as requiring consent. The analytics script loads only after you click \"Accept analytics\" in the banner; without a choice or after you reject, analytics does not load. When the version of this policy changes, the banner asks again.",
          "You can withdraw consent at any time: the \"Cookie settings\" button on this page opens the banner again, where you choose \"Reject analytics\". From the moment you click the button no analytics events are sent, and after you reject the page reloads without the analytics script.",
        ],
      },
      {
        id: "third_party",
        heading: "5. External resources",
        body: [
          [
            "Stripe: Stripe Checkout payment pages and the embedded payment form (js.stripe.com) in quickpay buttons on sellers' websites; Stripe uses its own cookies under its own policy,",
            "Discord: avatars and server icons from cdn.discordapp.com in the quickpay and quickshop dashboards, shown to signed in users,",
            "GitHub: theme previews from raw.githubusercontent.com in the theme gallery of the quickshop dashboard and in the admin panels, shown to signed in users,",
            "Cloudflare R2: shop logos and product and category icons on quickshop storefronts are loaded from the storage address we run at Cloudflare R2.",
          ],
          "When loading these resources, the browser sends its IP address to the provider concerned. Fonts are served from our own servers. Player avatars on storefronts are fetched by our server (the /api/avatar address), so the visitor's browser does not connect to mc-heads.net or minotar.net.",
        ],
      },
      {
        id: "control",
        heading: "6. Managing cookies",
        body: [
          "You can delete cookies and browser storage in your browser settings. Deleting essential cookies signs you out of the service, and deleting the stored choice shows the banner again.",
        ],
      },
    ],
  },

  dpa: {
    title: "Data processing agreement",
    summary: "Agreement between the Seller (controller of Buyers' data) and the Provider (processor), concluded under Article 28 GDPR.",
    sections: [
      {
        id: "parties",
        heading: "1. Parties and conclusion",
        body: [
          "Controller: the Seller who accepts this agreement in quickpay or quickshop.",
          `Processor: ${IDENTITY}. ${BRAND}`,
          "The agreement is concluded in electronic form by accepting it in the Service before starting to sell. The acceptance is recorded with the version and time.",
        ],
      },
      {
        id: "subject",
        heading: "2. Subject matter, nature and purpose",
        body: [
          "The Processor processes the Controller's Buyers' data only to handle the Controller's sales through the Services: creating the payment at Stripe, recording the sale or order, delivering the product (Discord role, code, bot message, in-game item through the plugin), notifications and webhooks for the Controller, purchase confirmation emails in quickshop, the public buyer list if the Controller enabled it, and making the data available in the Controller's dashboard and exports.",
        ],
      },
      {
        id: "data",
        heading: "3. Types of data and categories of data subjects",
        body: [
          "Data subjects: the Controller's Buyers and Discord server members who use the bot on the Controller's server.",
          "Types of data: email address, Discord user ID and username, in-game nickname, products bought, amounts, currencies, payment IDs, codes and messages delivered, delivery status, refunds and disputes. The agreement does not cover special categories of data.",
        ],
      },
      {
        id: "duration",
        heading: "4. Duration and end of the agreement",
        body: [
          "The agreement lasts as long as the Controller uses the Services. Before deleting the Account the Controller can download their Buyers' data in the export.",
          "When the agreement ends the Processor stops processing data on the Controller's behalf. Sales data remains only as the Processor's billing records, processed by the Processor as a separate controller for the purposes and periods described in the privacy policy; other data is deleted.",
        ],
      },
      {
        id: "obligations",
        heading: "5. The Processor's obligations",
        body: [
          "The Processor:",
          [
            "processes data only on documented instructions from the Controller, which are the sales configuration in the Services and this agreement; the Controller may send other instructions by email; the Processor says so if it considers an instruction unlawful,",
            "processes data personally and does not authorise other people to access it; if that changes, it will bind those people to confidentiality,",
            "applies the security measures described in the privacy policy, appropriate to the risk (Article 32 GDPR),",
            "uses sub-processors only under section 6,",
            "helps the Controller with Buyers' rights and with the obligations under Articles 32 to 36 GDPR, passing on requests it receives without undue delay,",
            "notifies the Controller of a personal data breach affecting its Buyers without undue delay after becoming aware of it, with the information needed to report the breach,",
            "makes available the information needed to demonstrate compliance and allows audits, primarily by answering written questions; an on-site inspection requires an agreed date and may not cover other Sellers' data.",
          ],
        ],
      },
      {
        id: "subprocessors",
        heading: "6. Sub-processors",
        body: [
          [
            "Vercel Inc.: application hosting and server logs,",
            "Purelymail (purelymail.com): sending purchase confirmation emails in quickshop,",
            "mc-heads.net and, as a fallback, minotar.net: fetching a character avatar from the nickname, if the Controller enabled the public buyer list.",
          ],
          "The database runs on the Processor's own server. The Controller gives general authorisation for the entities above. The Processor announces an intended addition or replacement of a sub-processor in the Services and to the Account's email address at least 14 days in advance; the Controller may object, and if the objection is not accommodated, may end the agreement by deleting the Account. Transfers outside the EEA are described in the privacy policy.",
          "Stripe and Discord process Buyers' data as separate controllers under their own contracts with Buyers and with the Controller.",
        ],
      },
      {
        id: "own_purposes",
        heading: "7. Processing for the Provider's own purposes",
        body: [
          "For the platform fee, billing records, security and abuse prevention, payment dispute handling and the /purchases bot command, the Provider processes Buyers' data as a separate controller under the privacy policy.",
        ],
      },
    ],
  },
};
