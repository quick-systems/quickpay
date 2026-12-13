import { formatPercent, formatPlanPrice, PLAN_CURRENCIES, planCatalog } from "@/lib/plans";
import { SELLER_GUIDE } from "@/content/seller-guide";

// Served at /docs#<slug>. Blocks: p, note, code, steps, list, table ({ head, rows }), h.
// `Backticks` render as inline code. Quote UI labels exactly as the dashboard shows them.

const PLANS = planCatalog();
const fee = (plan) => formatPercent(PLANS[plan].feePercent);
const prices = (plan) => PLAN_CURRENCIES.map((currency) => formatPlanPrice(plan, currency)).join(", ");
const shops = (plan) => (PLANS[plan].maxShops == null ? "Unlimited" : `Up to ${PLANS[plan].maxShops}`);
const yesNo = (value) => (value ? "Yes" : "No");

export const DOCS = [
  {
    section: "Getting started",
    slug: "introduction",
    title: "Introduction",
    summary: "What quickpay is, how money moves and what you need.",
    blocks: [
      { type: "p", text: "quickpay is the payment layer for Discord servers and websites. You sell Discord roles, license keys, downloads or anything else, and quickpay runs the checkout, records the payment and hands out what was bought." },
      { type: "p", text: "Every payment is created on your own Stripe account. quickpay never holds a balance, so the money never passes through us, and Stripe pays out to your bank on its normal schedule. Stripe takes the quickpay platform fee and its own processing fee from each payment." },
      { type: "h", text: "Two ways to sell" },
      {
        type: "list",
        items: [
          "In a Discord server: add the quickpay bot, create products, and members buy with `/buy`. Once the payment clears, the bot grants the role, sends the unique code and DMs your message.",
          "On your own website: register the site, create a checkout button and paste one snippet. Buyers pay in an embedded Stripe checkout, and your server can receive a signed webhook for every payment.",
        ],
      },
      { type: "h", text: "What you need" },
      {
        type: "list",
        items: [
          "A Discord account to sign in.",
          "A Stripe account, created or connected from the \"Payouts\" page.",
          "For Discord: a server you own, or where you have Manage Server or Administrator.",
          "For a website: a page where you can add HTML, and optionally a server that receives webhooks.",
        ],
      },
      { type: "note", text: "The dashboard is in English. Everything buyers see (the bot, the payment pages and the Stripe checkout) can be in one of 19 languages, chosen per server and per website." },
    ],
  },
  {
    section: "Getting started",
    slug: "dashboard",
    title: "The dashboard",
    summary: "Sign in and find your way around.",
    blocks: [
      { type: "p", text: "Sign in at `/auth` with \"Continue with Discord\". quickpay asks Discord for your profile, email and server list; the server list is how it knows which servers you can manage. A sign-in lasts 30 days. quickpay and quickshop share one account, so the same Discord account works in both." },
      {
        type: "table",
        head: ["Page", "What it is for"],
        rows: [
          ["Overview", "A setup checklist (\"Connect Stripe\", \"Add a place to sell\", \"List something to sell\", \"Make your first sale\"), key numbers, undelivered Discord orders, latest sales, \"Your servers\" and \"Your websites\"."],
          ["Sales", "Every payment your Stripe account received from servers and websites, with filters, search, refunds and the CSV export."],
          ["Websites", "Your registered websites, their checkout buttons, popup design, language and webhook."],
          ["Payouts", "Your Stripe account, the payment methods buyers can use, your fee and plan, and payouts from before the move to Stripe Connect."],
          ["Account", "Your plan, Stripe and sign out, the data download and account deletion. On a phone it is in the menu; on a larger screen it is under your avatar."],
        ],
      },
      { type: "p", text: "\"Your servers\" lists every Discord server you own or where you have Manage Server or Administrator. Servers with the bot show \"Manage\", or \"Set up\" while the setup is unfinished and the server has no products; the others show \"Add bot\". The list comes from Discord and is refreshed about once a minute, so a permission you just got can take a minute to show up." },
      { type: "note", text: "If the Overview shows \"Discord needs permission again\", click \"Reconnect Discord\". Your Discord sign-in expired or was revoked, and signing in again restores the server list." },
    ],
  },
  {
    section: "Getting started",
    slug: "connect-stripe",
    title: "Connect Stripe",
    summary: "Set up payouts before selling.",
    blocks: [
      { type: "p", text: "Open \"Payouts\" and click \"Connect Stripe\". Onboarding happens on Stripe: you pick your country, enter your business and bank details and Stripe verifies them. quickpay never sees your card details, bank details or API keys. If quickpay asks you to accept the seller terms first, accept them and onboarding continues." },
      { type: "p", text: "The STRIPE ACCOUNT card shows where you are:" },
      {
        type: "table",
        head: ["State", "Meaning", "What to do"],
        rows: [
          ["Not connected", "No Stripe account yet.", "Click \"Connect Stripe\"."],
          ["Setup unfinished", "Stripe still needs details before it accepts payments or pays you out.", "Click \"Finish Stripe setup\"."],
          ["In review", "Your details are in and Stripe is checking them. This usually clears within a day.", "Nothing. Test mode accounts sometimes stay here until switched to live."],
          ["Connected", "Ready to sell.", "\"Open Stripe dashboard\" opens your own Stripe Dashboard."],
          ["Not available", "This quickpay instance has no Stripe keys configured.", "Contact the operator."],
        ],
      },
      { type: "p", text: "One Stripe account is used for everything you sell: every website you own and every Discord server whose payouts you receive. The card refreshes by itself when you come back to the tab after finishing on Stripe." },
      { type: "note", text: "Sales only work once Stripe accepts payments for the account. Until then `/buy` tells members the shop is not open yet, and website buttons show as unavailable." },
    ],
  },
  {
    section: "Discord bot",
    slug: "add-bot",
    title: "Add the bot",
    summary: "Invite the bot and set up a server.",
    blocks: [
      {
        type: "steps",
        items: [
          "On the Overview, find the server under \"Your servers\" and click \"Add bot\" (or open it and click \"Add to Discord\").",
          "Discord shows the invite for that server. It asks for one permission, Manage Roles, which is all the bot needs to hand out a purchased role. Approve it.",
          "Discord brings you back to the setup: \"Language\" (what your members read), \"Currency\" (the default for new products) and \"Payments\" (who receives the money), then \"Ready\" with \"Add your first product\". \"Skip for now\" keeps the current settings (English and PLN for a new server); everything can be changed later in \"Settings\".",
          "In Discord, open Server Settings, Roles and drag the quickpay role above every role you want to sell. Discord does not let a bot give or remove a role at or above its own highest role.",
        ],
      },
      { type: "p", text: "The bot needs no other permission. Buyers talk to it through slash commands, and it answers with private replies and DMs, which need no channel permissions. It never reads messages and never pings anyone." },
      { type: "note", text: "Only someone who owns the server or has Manage Server or Administrator can add the bot or manage the server in quickpay. Anyone with those permissions can edit products and settings; money actions are limited, see \"Payouts for a server\"." },
    ],
  },
  {
    section: "Discord bot",
    slug: "server-page",
    title: "Your server page",
    summary: "Status, numbers, tabs and who can do what.",
    blocks: [
      { type: "p", text: "Open a server from the Overview. The header shows whether the server can sell:" },
      {
        type: "table",
        head: ["Badge", "Meaning"],
        rows: [
          ["Taking payments", "The payout account's Stripe is ready. `/buy` works."],
          ["No payout account", "Nobody receives payments for this server yet. The Discord server owner has to link an account in \"Settings\"."],
          ["Stripe not connected", "The payout account has no Stripe account."],
          ["Stripe setup unfinished", "The payout account still has to finish Stripe onboarding."],
        ],
      },
      { type: "p", text: "Below it are REVENUE (orders that were not refunded, per currency), ORDERS, ON SALE and NEEDS ATTENTION (orders that are retrying, failed, waiting for codes or over the buyer limit). The tabs are \"Products\", \"Orders\", \"Discounts\", \"Bot design\" and \"Settings\". Add `?tab=orders` (or `discounts`, `design`, `settings`) to the address to open one directly." },
      { type: "h", text: "Who can do what" },
      {
        type: "table",
        head: ["Person", "Can"],
        rows: [
          ["Anyone who owns the Discord server or has Manage Server or Administrator", "Edit products, unique codes and discount codes, retry or resend deliveries, change the bot design, language, currency and notifications."],
          ["The payout account (the quickpay account that receives the money)", "Everything above, plus refund the orders paid to it, see the buyer emails of those orders, and hand payouts to someone else."],
          ["The Discord server owner", "Everything a manager can, plus choose which account receives payments and see the payout history."],
        ],
      },
    ],
  },
  {
    section: "Discord bot",
    slug: "guild-products",
    title: "Products",
    summary: "Every option in the product editor.",
    blocks: [
      { type: "p", text: "Open \"Products\" and click \"New product\" (or \"Create your first product\"). The editor shows a live \"Preview in Discord\" of the `/buy` listing and of the DM the buyer gets. Cmd or Ctrl + Enter saves." },
      {
        type: "table",
        head: ["Field", "Rules", "Notes"],
        rows: [
          ["Name", "Required, up to 80 characters.", "Shown in `/buy`, on the receipt and in the DM."],
          ["Description", "Optional, up to 300 characters.", "A short line under the name in `/buy`."],
          ["Price", "At least 2.00 (200 for JPY), at most 100000. Two decimals, whole numbers for JPY. A comma works as the decimal mark.", "The floor is Stripe's minimum charge."],
          ["Currency", "One of 13 currencies.", "New products start in the server's \"Default currency\"."],
          ["What the buyer gets", "At least one of \"Role\", \"Message\" and \"Unique code\".", "Everything is delivered right after payment."],
          ["Role", "A role from the server's role list.", "See \"Selling roles\" for the rules."],
          ["How long", "\"Permanent\" or \"Time limited\". \"Days\" from 1 to 3650, with 7, 30, 90 and 365 days as shortcuts.", "Roles only. When the time runs out the bot removes the role; buying again extends it."],
          ["Message", "Up to 1500 characters. Discord markdown works.", "Sent by DM after payment. Use it for links, instructions or access details."],
          ["Unique code", "On or off.", "Each buyer gets one code from the product's pool. See \"Unique codes\"."],
          ["On sale", "On by default.", "Off pauses the product: it stays in the dashboard but `/buy` does not list it."],
          ["Limit per buyer", "\"Unlimited\", \"Once\" or \"Custom\" (\"Purchases per buyer\", 1 to 1000).", "Counts the buyer's purchases of this product that were not refunded, plus their open checkouts."],
        ],
      },
      { type: "h", text: "The product list" },
      { type: "p", text: "Filter by \"All\", \"On sale\" or \"Paused\". Each product has \"Edit\", \"Manage codes\" (unique code products), \"Duplicate\", \"Pause\" or \"Resume sales\", and \"Delete\". `/buy` lists the products on sale, oldest first. The product menu in Discord holds 25 entries, so only the first 25 products that are not sold out can be picked." },
      {
        type: "list",
        items: [
          "Changes apply to the next purchase. Orders already paid keep what they got.",
          "Saving a new price, currency, role, duration, message, unique code setting or limit, or pausing the product, closes the checkout links still open for it, so nobody pays an old price.",
          "\"Delete\" is refused while someone is paying for the product (pause it instead, or try again in half an hour) and while paid orders are waiting for a code from it.",
          "Deleting a product keeps its orders in your sales history.",
        ],
      },
    ],
  },
  {
    section: "Discord bot",
    slug: "roles",
    title: "Selling roles",
    summary: "How role delivery works and which roles can be sold.",
    blocks: [
      { type: "p", text: "The role picker lists the server's roles as the bot last reported them. A role the bot cannot hand out is marked with the reason, and a product cannot be saved with it. The bot checks the role on Discord again right before every grant." },
      { type: "p", text: "A role cannot be sold when:" },
      {
        type: "list",
        items: [
          "it is @everyone, or it is managed by an integration or another bot (booster, Twitch and bot roles);",
          "it has a staff permission, on the server or in any channel: Administrator, Kick Members, Ban Members, Manage Channels, Manage Server, View Audit Log, Manage Messages, Mention @everyone, Mute Members, Deafen Members, Move Members, Manage Nicknames, Manage Roles, Manage Webhooks, Manage Expressions, Create Expressions, Manage Threads, Manage Events, Create Events, Timeout Members, View Monetization Analytics, Priority Speaker, View Server Insights, Set Voice Channel Status, Pin Messages or Bypass Slowmode;",
          "it sits at or above the bot's highest role (\"The bot's role sits below this one\"). Drag the quickpay role above it in Server Settings, Roles;",
          "the bot lost Manage Roles, or the role was deleted.",
        ],
      },
      { type: "p", text: "If \"Role list not available yet\" shows, the bot has not reported this server's roles. It does so when it starts, when it joins and a few seconds after any role or channel change. You can still enter a role ID (Developer Mode, right click the role, Copy Role ID), and the bot checks it when it hands it out. Role deliveries wait (\"Waiting for the server's roles to sync\") until the bot has reported the roles." },
      { type: "h", text: "Time limited roles" },
      {
        type: "list",
        items: [
          "The role ends the chosen number of days after payment. The buyer sees the end date in the DM and in `/purchases`.",
          "Buying the same role again while it is active adds the days to the current end date.",
          "When it ends, the bot removes the role and DMs the buyer that their access ended. If Discord refuses (role order, missing Manage Roles), the bot tries again every hour.",
        ],
      },
      { type: "h", text: "When a role is taken back" },
      { type: "p", text: "A refund, or a payment dispute the buyer wins, removes the role and tells the buyer by DM. The role stays when the buyer already had it before buying, or when another active purchase still covers it. A buyer who left the server, or a role that was deleted, counts as done." },
      { type: "note", text: "If the bot is removed from the server, it cannot take roles back there. Ended roles and refunds in that server are retried for 7 days and then given up; remove those roles by hand if you add the bot back." },
    ],
  },
  {
    section: "Discord bot",
    slug: "unique-codes",
    title: "Unique codes",
    summary: "License keys, gift cards and one-time codes.",
    blocks: [
      { type: "p", text: "Turn on \"Unique code\" in a product and save. The code manager (\"Codes for <product>\") opens right away; later, use \"Manage codes\" on the product." },
      {
        type: "list",
        items: [
          "Paste codes into \"Add codes\", one per line, or load a .txt or .csv file under 1 MB.",
          "Up to 1000 codes per upload, each up to 500 characters. Repeated codes and codes already in stock are skipped, and the dialog says how many.",
          "The stock shows AVAILABLE, RESERVED (in open checkouts) and SOLD. Search covers unsold codes.",
          "A code can be deleted unless a buyer is checking out with it right now.",
        ],
      },
      { type: "p", text: "When a buyer picks the product, one code is reserved for their checkout, so two buyers never get the same one. A product with unique codes and no available code shows as sold out in `/buy`. Its checkout link is valid for 31 minutes, and a buyer can have at most 3 unpaid checkouts with reserved codes per server." },
      { type: "p", text: "The code is sent in the DM after payment and is always visible in `/purchases`, behind a spoiler. If a payment arrives while the pool is empty, the order shows \"Waiting for codes\" and is delivered automatically as soon as you add codes." },
      { type: "note", text: "A delivered code cannot be taken back. A refund or a lost dispute removes the role, but the code stays with the buyer, so deactivate it on your side if that matters." },
    ],
  },
  {
    section: "Discord bot",
    slug: "discount-codes",
    title: "Discount codes",
    summary: "Percentage codes buyers enter in /buy.",
    blocks: [
      { type: "p", text: "Open \"Discounts\" and fill NEW CODE:" },
      {
        type: "table",
        head: ["Field", "Rules"],
        rows: [
          ["Code", "2 to 32 characters: letters, numbers, `-` or `_`. Saved in capitals, unique per server. \"Generate\" makes a random one."],
          ["Percent off", "A whole number from 1 to 100."],
          ["Max uses", "Empty means no limit. When editing, it cannot go below the uses so far."],
        ],
      },
      { type: "p", text: "Buyers enter it in the `code` option: `/buy code:SUMMER20`. Capitals do not matter. The code applies to the product they pick from that menu, and the shop panel confirms it will be applied. A wrong or used up code is reported when they pick a product." },
      {
        type: "list",
        items: [
          "A use is held as soon as the checkout link is created, so two buyers can never take the last use. If the link expires unpaid or a delayed payment fails, the use is given back. A buyer who only closes checkout keeps the use until the link expires (24 hours, or 31 minutes for products with unique codes or a buyer limit). Running `/buy` again with the same code and product reuses the open link instead of holding a second use.",
          "A discounted price never goes below 2.00 (200 JPY), so a 100% code still charges that minimum.",
          "Turn a code off to stop it without losing its numbers. \"Used up\" shows when it reached its max uses.",
          "Discount codes work in Discord only. Website checkout buttons have no discount codes.",
        ],
      },
    ],
  },
  {
    section: "Discord bot",
    slug: "orders",
    title: "Orders and delivery",
    summary: "Order statuses, retries and resending.",
    blocks: [
      { type: "p", text: "Payments are recorded from Stripe, never from the buyer's browser, so closing the tab cannot lose an order. The bot checks for paid orders every 15 seconds and delivers them: the role first, then the DM with the message and the code. The DM and the private \"Payment complete\" message also carry a \"Receipt\" button with Stripe's receipt from your account and, when Invoices for buyers is on, an \"Invoice (PDF)\" button. Only the buyer sees them." },
      {
        type: "table",
        head: ["Status", "Meaning", "What to do"],
        rows: [
          ["Delivering", "Paid, the bot is handing it out.", "Nothing."],
          ["Delivered", "Role granted and DM sent (or the buyer's DMs were closed).", "\"Send again\" resends the code and the message, and the role if it has not ended."],
          ["Retrying", "The last attempt failed, for example because the role sits above the bot. The bot tries again after 1 minute, then waits twice as long each time, up to 15 minutes.", "Fix the cause shown under LAST DELIVERY ERROR."],
          ["Delivery failed", "40 attempts failed (about 9 hours) and the bot stopped.", "Fix the cause, then \"Retry delivery\"."],
          ["Waiting for codes", "Paid while the product had no codes.", "Add codes; it is delivered automatically."],
          ["Over buyer limit", "The buyer already reached the product's limit.", "Refund it, or \"Send anyway\"."],
          ["No Discord buyer", "The payment has no Discord account attached, so there is nothing to deliver.", "Nothing."],
          ["Disputed", "The buyer opened a dispute. Anything not yet delivered is held.", "Respond in your Stripe Dashboard."],
          ["Dispute lost", "The payment was reversed.", "Nothing; the role is removed."],
          ["Refunded", "The money went back to the buyer.", "Nothing."],
        ],
      },
      { type: "p", text: "Click an order for its details: the timeline, BUYER, EMAIL (only for the account that received the payment), DISCORD ID, ORDER ID, CODE, ROLE and LAST DELIVERY ERROR. \"Needs attention\" filters the orders that wait for you. The tab shows the latest 100 orders; \"Sales\" has all of them." },
      {
        type: "list",
        items: [
          "Closed DMs do not block delivery. The order still counts as delivered and the buyer sees everything with `/purchases`.",
          "A buyer who left the server cannot get a role, so the order retries like any other failure.",
          "Sending an order again is limited to 3 times in 10 minutes and 6 times a day per order.",
        ],
      },
    ],
  },
  {
    section: "Discord bot",
    slug: "bot-commands",
    title: "Bot commands",
    summary: "What members can run and what they see.",
    blocks: [
      {
        type: "table",
        head: ["Command", "Where", "What it does"],
        rows: [
          ["`/buy [code]`", "In a server", "A private shop panel: products on sale with price, description, stock (\"N left\") and access length. Sold out products are shown crossed out. Picking one returns a \"Pay now\" link. `code` is an optional discount code."],
          ["`/purchases`", "In a server", "A private list of your latest 15 purchases in this server: status, role end date, codes (behind a spoiler) and the seller's message."],
          ["`/help`", "In a server or a DM with the bot", "Explains how quickpay works and lists the commands. In a server the answer is visible to the channel."],
          ["`/dashboard`", "In a server or a DM with the bot", "A private link to the quickpay dashboard."],
        ],
      },
      { type: "h", text: "What a buyer sees" },
      {
        type: "steps",
        items: [
          "`/buy` shows the shop. If the server cannot sell yet, it says why instead (no payout account, Stripe not connected or not finished).",
          "Picking a product shows \"Almost there\" with a \"Pay now\" button and the buyer notice. The link opens Stripe Checkout in the server's language.",
          "After paying, the buyer lands on \"Payment received\". Within about 15 seconds the role is added, the DM arrives and the private message changes to \"Payment complete\".",
          "If they close checkout, the message changes to \"Payment canceled\", and the same link can still be paid until it expires: after 24 hours, or 31 minutes for products with unique codes or a buyer limit. Running `/buy` again for the same product reuses the open link.",
        ],
      },
      { type: "note", text: "Command descriptions follow each member's own Discord language. Everything the bot writes follows the server's language from \"Settings\". A member can start at most 5 checkouts a minute in a server." },
    ],
  },
  {
    section: "Discord bot",
    slug: "bot-design",
    title: "Bot design",
    summary: "Colors, style, images and wording of the bot's messages.",
    blocks: [
      { type: "p", text: "The \"Bot design\" tab changes how the bot's panels look in this server. The preview is rendered by the same code the bot uses; pick the panel with \"Message to preview\" (Shop, Checkout, Paid, Delivery DM, Purchases, Warning, Error, Expired)." },
      {
        type: "table",
        head: ["Group", "Options"],
        rows: [
          ["Presets", "Quickpay, Minimal, Arcade, Royal, Business. A preset changes colors, headings, separators and wording."],
          ["Colors", "The colored bar on each panel, HEX only: Primary, Shop panel, Checkout panel, Purchases panel, Success and delivery, Errors, Warnings, Info and help."],
          ["Style", "\"Headings\" (large, medium, small), \"Between sections\" (lines or space only), \"Timestamp on every panel\" (shown in each buyer's time zone) and \"Emoji on the pay button\" (one standard emoji; Discord always shows link buttons in grey)."],
          ["Images", "\"Thumbnail (shop, checkout, delivery)\" and \"Banner above the shop\", as https links up to 512 characters."],
          ["Texts", "23 texts in five groups: Shop (/buy), Checkout, After payment, Purchases and errors, Every panel. Each has its own limit, from 80 to 400 characters. Use `{product}` and `{code}` where a text offers them. An empty text uses the default, translated into the server's language."],
          ["Your variants", "Save up to 6 named designs and apply them later."],
        ],
      },
      { type: "p", text: "\"Save draft\" keeps your work without changing the bot. \"Publish\" makes it live: `/buy` uses it at once, the other messages within a minute. Undo and redo (Ctrl+Z, Ctrl+Shift+Z), a reset on each field and \"Reset all\" are in the toolbar." },
      { type: "note", text: "Product data, prices, the buyer notice, button actions and permissions always come from quickpay and cannot be changed here. Texts you write are sent as written, whatever the server's language." },
    ],
  },
  {
    section: "Discord bot",
    slug: "server-settings",
    title: "Server settings",
    summary: "Language, currency and sale alerts.",
    blocks: [
      { type: "h", text: "Language and currency" },
      { type: "p", text: "\"Language\" sets what buyers read: the bot's panels, DMs, `/purchases`, errors, `/help`, the payment pages and Stripe Checkout. \"Default currency\" is the currency new products start in; each product can still use its own. Click \"Save\". The bot picks it up within a minute." },
      { type: "h", text: "Notifications" },
      { type: "p", text: "Sale alerts post a message to a Discord channel when things happen in this server's shop. The switch in the NOTIFICATIONS card turns them on or off. In Discord, open Server Settings, Integrations, Webhooks, New Webhook, pick the channel and copy the webhook URL. Paste it as \"Discord webhook URL\", choose the events under NOTIFY ME ABOUT and click \"Save notifications\". \"Send test\" posts a test message to the saved URL." },
      {
        type: "table",
        head: ["Event", "Default", "Sent when"],
        rows: [
          ["New sale", "On", "A payment went through."],
          ["Failed payment", "Off", "A delayed payment method (for example a bank debit) failed after checkout, or a paid order could not be delivered because the product is out of codes or the buyer is over the limit. Cards declined in checkout are not reported."],
          ["Checkout started", "Off", "A member opened checkout, with the discount code if one was used."],
          ["Refund issued", "Off", "A payment was fully refunded, from quickpay or from Stripe."],
          ["Disputes", "On", "A buyer disputed a payment, or a dispute closed."],
        ],
      },
      { type: "p", text: "Payout changes (a new payout account, a handover) are always posted while sale alerts are on." },
      { type: "note", text: "Only Discord webhook URLs are accepted: `https://discord.com/api/webhooks/...`, the same URL copied from Discord Canary or PTB (`canary.discord.com`, `ptb.discord.com`) or an old `discordapp.com` one. They are saved as `discord.com`. A `thread_id` for a forum thread is kept." },
    ],
  },
  {
    section: "Discord bot",
    slug: "server-payouts",
    title: "Payouts for a server",
    summary: "Choose, move and hand over who receives the money.",
    blocks: [
      { type: "p", text: "Each server has one payout account: the quickpay account whose Stripe receives `/buy` payments. It is shown in \"Settings\", \"Payouts\". Server managers can never move it." },
      {
        type: "list",
        items: [
          "The Discord server owner links their own account with \"Receive payments here\", or \"Move payouts to me\" when another account receives them. Their Stripe must be Connected.",
          "The payout account can \"Hand over\" payouts by \"Their Discord user ID\" (Developer Mode, right click the person, Copy User ID). The person needs Manage Server in this Discord server and a Connected Stripe account, and accepts or declines on the server page. Nothing changes until they accept. The offer expires after 7 days and can be withdrawn with \"Cancel handover\".",
          "When payouts move, new sales go to the new account and the old account's open checkouts are closed. Orders already paid stay with the account that received them, and only that account can refund them.",
          "The old and the new payout account both get a DM from the bot, and the sale alert channel is told.",
          "\"Recent changes\" lists the last 20 changes. Only the payout account and the Discord server owner see it.",
        ],
      },
      { type: "note", text: "If the payout account is deleted, its payouts are released and `/buy` is blocked until the Discord server owner links an account again." },
    ],
  },
  {
    section: "Discord bot",
    slug: "bot-troubleshooting",
    title: "Bot troubleshooting",
    summary: "Common problems and their fixes.",
    blocks: [
      {
        type: "table",
        head: ["Problem", "Fix"],
        rows: [
          ["Slash commands do not show up", "Discord can take a few minutes after the bot joins. Check that members may use the app's commands in that channel (Server Settings, Integrations, quickpay)."],
          ["`/buy` says the shop is not open yet", "The server has no payout account, or its Stripe is not connected or not finished. The badge on the server page says which."],
          ["`/buy` says nothing is on sale", "No product is \"On sale\"."],
          ["A product shows as sold out", "It uses unique codes and has none available. Add codes."],
          ["Orders stay in \"Retrying\"", "Read LAST DELIVERY ERROR. Usually the quickpay role sits below the sold role: drag it above. Otherwise the bot lost Manage Roles, or the buyer left the server."],
          ["\"Role list not available yet\"", "The bot is offline or has not synced this server yet. It syncs when it starts, when it joins and after role changes."],
          ["A buyer got no DM", "Their DMs from server members are closed. Delivery still completed; they can run `/purchases`."],
          ["\"That is not a Discord webhook URL\"", "Copy the URL from Server Settings, Integrations, Webhooks, Copy Webhook URL. Only Discord's own `/api/webhooks/` URLs work."],
        ],
      },
    ],
  },
  {
    section: "Websites",
    slug: "add-website",
    title: "Add a website",
    summary: "Register a website to sell from.",
    blocks: [
      { type: "p", text: "Open \"Websites\" and click \"Add website\" (\"Add your first website\" on an empty list). The setup has three steps: \"Address\", where you enter the address you sell from as \"Website address\", including the protocol and the port if you use one, for example `https://shop.example.com` or `http://localhost:3000`, and optionally a \"Name\" of up to 60 characters; \"First button\", where you can create your first checkout button or click \"Skip for now\"; and \"Review\", where \"Add website\" saves it. \"Get the snippet\" then opens the website page." },
      {
        type: "list",
        items: [
          "Only the origin is kept: protocol, host and port. A path is dropped, and a missing protocol defaults to https.",
          "`www.example.com` and `example.com` are different origins. Register the one your page actually loads on.",
          "A website can be registered by one quickpay account only.",
          "After checkout, buyers return to the page they bought on, and only ever to this origin. That is what stops a checkout link from sending them elsewhere.",
        ],
      },
      { type: "p", text: "The website page shows REVENUE and SALES for the last 30 days, EARNED, ALL TIME, \"Popup design\" and three tabs. \"Buttons\" holds the checkout buttons. \"Settings\" has the GENERAL card (\"Name\", \"Website address\" and \"Fallback return page\"), PAYMENTS (Stripe status, your fee and the currencies your buttons use), CHECKOUT LANGUAGE and DANGER ZONE. \"Webhook\" has the PAYMENT WEBHOOK card. A new website address takes effect as soon as you click \"Save changes\"." },
      { type: "p", text: "The name is how the website shows up in the dashboard, on the overview and in \"Sales\". It is optional, up to 60 characters, and without one the website shows its address. Buyers never see it." },
      { type: "p", text: "The snippet sends buyers back to the page they bought on. The \"Fallback return page\" is used when a checkout arrives without a return address, for example one your own server starts through the API. It must be a full URL on the website's address. Each button can set its own fallback, which wins over the website's." },
      { type: "h", text: "Delete a website" },
      { type: "p", text: "In the \"Settings\" tab of the website page, under DANGER ZONE, click \"Delete website\" and confirm. quickpay first closes the checkouts still open on the site, then removes the website with its buttons, popup design and webhook. Its sales stay in your history." },
      {
        type: "list",
        items: [
          "If someone is paying on the site at that moment, deleting is refused (\"Someone is paying on this website right now.\"); try again in a few minutes.",
          "A payment that completes while the website is being deleted is still recorded in \"Sales\", without a webhook.",
          "Every embedded button stops working. Registering the same address again gives new ids, so the snippets have to be pasted again.",
        ],
      },
    ],
  },
  {
    section: "Websites",
    slug: "checkout-buttons",
    title: "Checkout buttons",
    summary: "Create a button and embed it.",
    blocks: [
      { type: "p", text: "Each button is one thing you sell. In the \"Buttons\" tab of the website page, fill \"Item\" (\"What are you selling?\", up to 120 characters), \"Price\" and \"Currency\" (it starts in the currency your buttons use most), and click \"Add button\". The price follows the same rules as Discord products: at least 2.00 (200 for JPY), at most 100000, whole numbers for JPY, and a comma works as the decimal mark." },
      { type: "p", text: "Click \"Embed\", then \"Copy\", and paste the snippet into your page where the button should appear:" },
      { type: "code", text: "<quickpay-checkout-button\n  website-id=\"web_...\"\n  checkout-button-id=\"btn_...\"\n></quickpay-checkout-button>\n<script src=\"https://quickpay.kotelek.dev/quickpay.v1.js\"></script>" },
      {
        type: "list",
        items: [
          "Load the script once per page, after the buttons. One script serves any number of buttons.",
          "The button reads \"Buy <name> - <price> <currency>\" in the website's checkout language. Add a `label` attribute to write your own text, for example `label=\"Get VIP\"`.",
          "A click opens an embedded Stripe checkout in a popup. Nothing about your page layout has to change.",
          "After paying, the buyer comes back to the same page with `?quickpay=paid&quickpay_session=cs_...`, which the script removes from the address bar. Payment methods that open a bank or wallet page send the buyer back even when they cancel there, so the script checks the checkout and, if nothing was paid, shows \"Checkout canceled\" with \"Try again\". Fulfil orders from the webhook, not from these parameters.",
          "The button shows as unavailable (greyed out, with \"This shop cannot take payments right now\" under it) until Stripe accepts payments for your account. The website page says so too, with a link to finish setup.",
          "The button and the popup draw inside their own shadow DOM, so your site's CSS cannot break them. To change the button from your own stylesheet, target `quickpay-checkout-button::part(button)`, and `quickpay-checkout-button` itself for spacing or alignment.",
          "Click \"Embed\" on a button to see a live preview of the real script on a light or dark sample page, on desktop and mobile. Clicking the preview opens the real popup in test mode, so no payment can be made.",
          "The script hydrates the buttons that are in the page when it loads. A button inserted later, for example after a route change in a single page app, is not picked up; load the script after inserting it.",
          "The browser console shows `quickpay` warnings, for example for a wrong website-id or checkout-button-id.",
        ],
      },
      { type: "h", text: "Edit or delete a button" },
      { type: "p", text: "\"Edit\" changes the name, price and currency with the same rules as above. The snippet stays the same, buyers see the change the next time the page loads, and checkouts still open at the old price are closed. \"Delete\" stops the button wherever it is embedded and closes its open checkouts; its sales stay in your history." },
    ],
  },
  {
    section: "Websites",
    slug: "website-language",
    title: "Website language",
    summary: "The language buyers on your site read.",
    blocks: [
      { type: "p", text: "The CHECKOUT LANGUAGE card in the \"Settings\" tab sets the language of the buy button, the popup, the buyer notice and the embedded Stripe checkout for this website. Pick a language and click \"Save language\" (\"The checkout now speaks <language>.\")." },
      { type: "p", text: "A `label` you set on the button and texts you wrote in \"Popup design\" stay as written. See \"Languages and currencies\" for the list." },
    ],
  },
  {
    section: "Websites",
    slug: "popup-design",
    title: "Popup design",
    summary: "Make the checkout popup match your site.",
    blocks: [
      { type: "p", text: "On a website page click \"Popup design\". The preview runs the real checkout script, on \"Desktop\" and \"Mobile\"." },
      {
        type: "table",
        head: ["Group", "Options"],
        rows: [
          ["Presets", "Quickpay Night, Paper, Terminal, Candy, Slate. A preset changes colors, shape, type and layout; your texts stay."],
          ["Colors", "13 colors, HEX only: Primary, Accent, Popup background, Surfaces and cards, Main text, Secondary text, Buttons, Borders, Hover, Success, Error, Warning, Info. The editor checks the text contrast."],
          ["Shape and spacing", "\"Popup corner radius\" and \"Button corner radius\" (0 to 28), \"Button shape\" (square, rounded, pill), \"Button style\" (solid, outline, soft), \"Form fields (Stripe)\" (rectangular, rounded, pill), \"Shadow\" (none, soft, strong), \"Border\" (0, 1 or 2 px), \"Spacing\" (compact, normal, roomy), \"Popup width\" (narrow, normal, wide) and \"Font\"."],
          ["Branding", "\"Shop name\" (60 characters), \"Text under the name\" (120), \"Logo link\" (an https image, shown at most 28 px high) and \"Footer\" (160)."],
          ["Layout", "\"Header\" (left or center), \"Order summary\" (top, bottom or hidden), \"On phones\" (bottom sheet or centered)."],
          ["Your variants", "Up to 6 saved designs."],
        ],
      },
      { type: "p", text: "\"Save draft\" keeps your work while buyers keep seeing the published popup. \"Publish\" makes it live on your site. The popup background, button color, field shape and font are passed to the Stripe form too." },
      { type: "note", text: "The amount, currency, recipient and the buyer notice cannot be changed or hidden." },
    ],
  },
  {
    section: "Websites",
    slug: "payment-webhooks",
    title: "Payment webhooks",
    summary: "Receive payment data on your own server.",
    blocks: [
      { type: "p", text: "In the \"Webhook\" tab of the website page, enter your endpoint URL in the PAYMENT WEBHOOK card and click \"Save\". quickpay then POSTs a signed JSON event to it when a payment completes, is refunded or is disputed. This is how your backend grants the purchase: unlock an account, hand out a key, whatever you sell." },
      {
        type: "list",
        items: [
          "The URL must use https and point at a public host. Private, loopback and link-local addresses are refused.",
          "Empty the field and save to turn the webhook off (\"Webhook turned off\").",
          "Each website has its own signing secret, starting with `whsec_`. \"Rotate\" replaces it, and the old one stops working at once.",
          "\"Send test event\" sends an event named `test` and shows your endpoint's answer.",
        ],
      },
      { type: "p", text: "Each request carries these headers:" },
      { type: "code", text: "Content-Type: application/json\nUser-Agent: quickpay-webhooks/1\nX-Quickpay-Event: payment.completed\nX-Quickpay-Timestamp: 1758000000\nX-Quickpay-Signature: sha256=<hex>" },
      { type: "p", text: "A payment.completed event looks like this:" },
      { type: "code", text: "{\n  \"id\": \"evt_...\",\n  \"event\": \"payment.completed\",\n  \"created\": 1758000000,\n  \"data\": {\n    \"sale_id\": \"...\",\n    \"website_id\": \"web_...\",\n    \"button_id\": \"btn_...\",\n    \"product\": \"VIP rank\",\n    \"amount\": 9.99,\n    \"currency\": \"USD\",\n    \"customer_email\": \"buyer@example.com\",\n    \"payment_intent\": \"pi_...\",\n    \"receipt_url\": \"https://pay.stripe.com/receipts/...\",\n    \"invoice_url\": null,\n    \"invoice_pdf\": null,\n    \"created_at\": \"2026-01-01T12:00:00.000Z\"\n  }\n}" },
      {
        type: "table",
        head: ["Event", "When", "data"],
        rows: [
          ["`payment.completed`", "A payment succeeded. For delayed payment methods, once the money arrived.", "As above. `amount` is what the buyer paid, in major units (9.99, not 999). `receipt_url` is Stripe's receipt from your account; `invoice_url` and `invoice_pdf` link the invoice when Invoices for buyers is on, otherwise `null`."],
          ["`payment.refunded`", "The payment was fully refunded, from quickpay or from Stripe. A partial refund sends nothing.", "`sale_id`, `website_id`, `product`, `amount`, `currency`, `customer_email`, `payment_intent`."],
          ["`payment.disputed`", "The buyer opened a dispute, or Stripe updated it.", "The refund fields plus `dispute_id`, `status` and `reason`, with Stripe's values."],
          ["`payment.dispute_closed`", "The dispute closed.", "The disputed fields plus `outcome`: `won`, `lost` or `other`."],
          ["`test`", "You clicked \"Send test event\".", "`website_id` and `message`."],
        ],
      },
      { type: "p", text: "Verify every request before trusting it. The signature is HMAC-SHA256 of `timestamp + \".\" + rawBody` with your signing secret:" },
      { type: "code", text: "import crypto from \"crypto\";\n\nfunction verify(headers, rawBody, secret) {\n  const ts = headers[\"x-quickpay-timestamp\"];\n  const sig = headers[\"x-quickpay-signature\"];\n  const expected = \"sha256=\" + crypto\n    .createHmac(\"sha256\", secret)\n    .update(ts + \".\" + rawBody)\n    .digest(\"hex\");\n  return sig?.length === expected.length &&\n    crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));\n}" },
      { type: "note", text: "Read the raw request body for the check; re-serializing parsed JSON can change the bytes. Reject timestamps older than a few minutes to stop replays. Answer 2xx within 5 seconds: quickpay does not retry a failed or slow delivery, so keep the handler fast and idempotent (key it on `sale_id`), and use \"Sales\" to catch up on anything your server missed." },
    ],
  },
  {
    section: "Websites",
    slug: "website-troubleshooting",
    title: "Website troubleshooting",
    summary: "Common problems and their fixes.",
    blocks: [
      {
        type: "table",
        head: ["Problem", "Fix"],
        rows: [
          ["The button does not appear", "Check that the snippet's ids match the dashboard and that the script loads: no content blocker or Content Security Policy may block `quickpay.kotelek.dev` or `js.stripe.com`. The console shows `quickpay` warnings."],
          ["The button is greyed out", "Stripe does not accept payments for your account yet: connect or finish it on \"Payouts\"."],
          ["Clicking does nothing, or the popup closes at once", "Check the console for a `quickpay` warning. Common causes: a content blocker on `js.stripe.com`, or Stripe setup that became incomplete since the page loaded."],
          ["The buyer lands on the home page after paying", "The page's origin differs from the registered one (for example www and no www). Register the exact origin."],
          ["The webhook test fails", "The URL must be https on a public host and answer 2xx within 5 seconds. The error shows the status your endpoint returned."],
          ["Signatures never match", "Verify the raw body, use the current secret (after \"Rotate\", update your server) and keep `sha256=` in the comparison."],
        ],
      },
    ],
  },
  {
    section: "Money",
    slug: "fees",
    title: "Plans and fees",
    summary: "What quickpay costs and what Pro and Network add.",
    blocks: [
      { type: "p", text: "Every account starts on Free, which costs nothing and takes a percentage of each sale as a platform fee. Pro and Network are monthly plans with a lower platform fee or none. Selling works the same on every plan, with unlimited servers, websites and products." },
      {
        type: "table",
        head: ["", "Free", "Pro", "Network"],
        rows: [
          ["Platform fee per sale", fee("BASIC"), fee("PRO"), fee("NETWORK")],
          ["Price a month", "Nothing", prices("PRO"), prices("NETWORK")],
          ["quickshop shops", shops("BASIC"), shops("PRO"), shops("NETWORK")],
          ["quickshop sales history", `${PLANS.BASIC.analyticsDays} days`, `${PLANS.PRO.analyticsDays} days`, `${PLANS.NETWORK.analyticsDays} days`],
          ["Pro themes and a custom domain in quickshop", yesNo(PLANS.BASIC.proThemes), yesNo(PLANS.PRO.proThemes), yesNo(PLANS.NETWORK.proThemes)],
          ["Priority support", yesNo(PLANS.BASIC.prioritySupport), yesNo(PLANS.PRO.prioritySupport), yesNo(PLANS.NETWORK.prioritySupport)],
        ],
      },
      { type: "p", text: "One plan covers quickpay and quickshop. In quickpay the plan changes the platform fee and nothing else; shops, sales history, themes and custom domains are quickshop features of the same plan, see the quickshop docs." },
      { type: "p", text: "Stripe charges its own processing fee on every payment, taken from your Stripe balance, since the payment is created on your account. Your current rate is YOUR FEE on \"Payouts\". An account can also have a custom rate, which is shown there as such and applies on every plan." },
      { type: "h", text: "Upgrade, switch, cancel" },
      {
        type: "list",
        items: [
          "On \"Account\", pick the currency you want to pay in (PLN, EUR or USD; the page suggests one from your browser language), then \"Choose Pro\" or \"Choose Network\". Stripe Checkout opens, and the subscription and its invoices stay in that currency. The new rate applies to checkouts started after Stripe confirms the payment.",
          "The checkout asks for your name and billing address. A company name and tax ID are optional: leave them empty if you buy as a private person.",
          "On a paid plan, \"Switch to Network\" or \"Switch to Pro\" opens a Stripe page that shows the prorated amount before you confirm. A switch keeps the currency of your subscription.",
          "\"Manage plan\" opens the Stripe billing portal: payment method, billing details, invoices and cancellation.",
          "Every plan payment gets an invoice, listed under BILLING on \"Account\". See Invoices and receipts.",
          "A cancelled plan stays active until the end of the paid period, and \"Account\" shows the date.",
          "If a renewal payment fails and Stripe marks the subscription past due, the account returns to Free and its fee until the subscription is paid.",
        ],
      },
    ],
  },
  {
    section: "Money",
    slug: "payouts",
    title: "Payouts",
    summary: "How you get paid.",
    blocks: [
      { type: "p", text: "Because payments land on your own Stripe account, Stripe pays you out to your bank on its normal schedule. There are no payout requests in quickpay and no waiting on us. Payout timing, currency conversion and bank details are all set in your Stripe Dashboard." },
      { type: "p", text: "Once Stripe is connected, PAYMENT METHODS lists how buyers can pay you: the methods that are on in your Stripe account and that Stripe has activated for it. Every checkout, in Discord and on your websites, uses them, and each buyer only sees the ones that fit the price's currency and their country. \"Turn on more in Stripe\" opens the payment method settings in your Stripe Dashboard. Methods you turned on that Stripe still has to activate are listed under \"Turned on, waiting for Stripe\". See Payment methods in the seller guide for which ones to pick." },
      { type: "p", text: "Once Stripe is connected, INVOICES FOR BUYERS under the Stripe account turns on Stripe invoices for your sales (see Invoices and receipts)." },
      { type: "p", text: "\"Earlier payouts\" on the Payouts page lists payout requests from before quickpay moved to Stripe Connect, with their status (Paid, Pending, Rejected). It only shows when you have any." },
      { type: "note", text: "You are the seller of record. You can also refund in your Stripe Dashboard; quickpay notices it and updates the sale, the role and your webhook the same way." },
    ],
  },
  {
    section: "Money",
    slug: "refunds-disputes",
    title: "Refunds and disputes",
    summary: "What a refund or a chargeback does.",
    blocks: [
      { type: "p", text: "Refund from \"Sales\" or from the server's \"Orders\". Only the account that received the payment can refund it. The refund is made on your Stripe account, and the sale shows \"Refund pending\" until Stripe confirms it, usually within seconds. When the payment carried a platform fee, that fee is returned too." },
      {
        type: "list",
        items: [
          "A full refund marks the sale refunded, removes the role (unless the buyer had it before or another purchase covers it), DMs the buyer and sends `payment.refunded` to the website webhook.",
          "A delivered code is not taken back.",
          "A partial refund made in Stripe does not mark the sale refunded and changes nothing else in quickpay.",
          "When the payment has an invoice (Invoices for buyers), every refund gets a credit note on your Stripe account, partial refunds made in the Stripe Dashboard too.",
          "A refund can be refused, for example when your Stripe balance is too low or the payment is disputed. The message then ends with \"No money was returned.\"",
        ],
      },
      { type: "h", text: "Disputes" },
      { type: "p", text: "When a buyer disputes a payment with their bank, anything not yet delivered for that order is held, the Disputes alert is posted (on by default) and websites get `payment.disputed`. Access already delivered stays until the dispute closes. Respond to the dispute in your Stripe Dashboard." },
      {
        type: "list",
        items: [
          "Won, or closed without a chargeback: the hold is released and anything held is delivered.",
          "Lost: the order ends like a refund. The role is removed, nothing more is delivered, and a delivered code is recorded as kept by the buyer.",
          "An account cannot be deleted while it has an open dispute.",
        ],
      },
    ],
  },
  {
    section: "Money",
    slug: "invoices",
    title: "Invoices and receipts",
    summary: "Which documents you and your buyers get.",
    blocks: [
      { type: "p", text: "Documents come from two sides: what buyers pay you in Discord and on your websites, where you are the seller, and what you pay for your plan and in platform fees, where the operator of quickpay and quickshop is." },
      { type: "h", text: "Receipts for buyers" },
      {
        type: "list",
        items: [
          "Payments are made on your own Stripe account, so Stripe's receipt comes from you, with your branding and public business details. Stripe emails it when Successful payments and Refunds are on under Settings, Customer emails in your Stripe Dashboard.",
          "Website webhooks carry `receipt_url`, a link to that receipt your site can show or email.",
          "In Discord, the bot's DM and its private \"Payment complete\" message carry a \"Receipt\" button, and an \"Invoice (PDF)\" button when Invoices for buyers is on. Only the buyer sees them. The DM and `/purchases` are the buyer's record of what they got.",
        ],
      },
      { type: "h", text: "Invoices for buyers" },
      { type: "p", text: "Off by default. Turn on INVOICES FOR BUYERS on \"Payouts\" and Stripe issues a paid invoice from your own Stripe account for every payment, in Discord and on websites." },
      {
        type: "list",
        items: [
          "Checkout then asks for a billing address and offers \"I'm purchasing as a business\", with the business name and VAT ID, which the invoice carries.",
          "The invoice follows your Stripe invoice settings: numbering and prefix, footer, branding and your own tax ID. Set them in your Stripe Dashboard under Settings, Billing, Invoices before you turn this on.",
          "Stripe emails the invoice with its receipt when Successful payments is on, and website webhooks carry `invoice_url` and `invoice_pdf`.",
          "Stripe charges a fee for each invoice it makes this way, taken from your Stripe balance.",
          "The setting belongs to your Stripe account, so it covers your quickshop sales too, and applies to checkouts started a minute after you change it.",
          "With it off, a buyer who needs an invoice asks you, and you issue it from your accounting tool or your Stripe Dashboard. \"Sales\" shows the buyer's email.",
        ],
      },
      { type: "h", text: "Refunds and credit notes" },
      { type: "p", text: "When a refunded payment has an invoice, quickpay gives every refund a credit note on your Stripe account, also full and partial refunds made in the Stripe Dashboard. Stripe emails it to the buyer. A credit note that fails is logged and can be issued from the invoice in your Stripe Dashboard." },
      { type: "h", text: "Invoices for your plan" },
      {
        type: "list",
        items: [
          "Every Pro or Network payment gets an invoice in the currency you chose at checkout. BILLING on \"Account\" lists your latest 24 documents with number, date, total and status (Paid, Due, Void or Unpaid), each with \"PDF\" and \"View\", and credit notes for anything refunded, partial refunds included.",
          "\"Billing details\" opens Stripe's billing page to change the name, address and email on later documents, and the company name and tax ID if you have them. It shows once you have a billing profile, after your first checkout or fee document.",
          "A company name and tax ID are optional. Without them, documents show your name and address only.",
        ],
      },
      { type: "h", text: "Platform fee documents" },
      {
        type: "list",
        items: [
          "On the 2nd of each month, every seller who paid platform fees in the previous month gets a document listing those fees per app, quickpay and quickshop.",
          "The fees were already taken from each sale as Stripe application fees, so the document is issued as paid and nothing is charged again.",
          "A Stripe document holds one currency, so a month with sales in several currencies gets one document per currency.",
          "Fees returned with a refund before the document is made are left out of it.",
          "They show under BILLING on \"Account\", next to your plan invoices, in quickpay and quickshop.",
        ],
      },
      { type: "p", text: "Plan invoices, platform fee documents and their credit notes name the operator of quickpay and quickshop as the issuer, with their address. The operator is not registered for VAT, so these documents carry no VAT and say why." },
      { type: "note", text: "You are the seller of record, so VAT and other taxes on your sales are yours, and quickpay does not add tax to your checkouts. The platform fee shows on each payment in your Stripe Dashboard as an application fee." },
    ],
  },
  {
    section: "Money",
    slug: "sales",
    title: "Sales and exports",
    summary: "Every payment, with filters and a CSV export.",
    blocks: [
      { type: "p", text: "\"Sales\" lists every payment your Stripe account received from servers and websites, newest first, 50 per page, with REVENUE and SALES for the last 30 days, EARNED, ALL TIME and, if any, REFUNDED." },
      {
        type: "list",
        items: [
          "Filter by status (\"All\", \"Needs attention\", \"Refunded\") and by source (\"All sources\", \"Discord\", \"Website\").",
          "Search by item, email, Discord ID or sale ID.",
          "Retry a Discord delivery or refund a sale from its row.",
          "Sales of servers you manage but whose payouts go to someone else are not listed here; they are in that server's \"Orders\".",
        ],
      },
      { type: "p", text: "\"Export CSV\" downloads all your sales, whatever the filter, as `quickpay-sales.csv` with the columns `date`, `source`, `item`, `amount`, `currency`, `customer_email`, `channel` (website or server name), `refunded`, `delivery_status`, `role_expires_at`, `role_removed_at` and `dispute`. Amounts use the currency's own decimals: two for most, none for JPY. A sale of a deleted website has an empty `channel`." },
    ],
  },
  {
    section: "Money",
    slug: "languages-currencies",
    title: "Languages and currencies",
    summary: "What buyers can read and pay in.",
    blocks: [
      { type: "p", text: "19 languages: English, Polski, Deutsch, Français, Español, Italiano, Português (Brasil), Nederlands, Svenska, Norsk (bokmål), Dansk, Suomi, Čeština, Slovenčina, Magyar, Română, Türkçe, Українська and 日本語. English is the default for every server and website." },
      {
        type: "list",
        items: [
          "A server's language covers the bot's panels, DMs, `/purchases`, errors, `/help`, the payment pages and Stripe Checkout.",
          "A website's language covers the buy button, the popup, the buyer notice and the embedded Stripe checkout.",
          "Stripe has no Ukrainian checkout, so with Українська Stripe uses the buyer's browser language.",
          "The terms and privacy links lead to the Polish documents for Polski and to the English ones for every other language.",
          "Product names, descriptions, messages and texts you write are never translated.",
          "The DMs about payouts for a server (a handover offered, accepted, declined, cancelled or expired, payouts moved) are in that server's language.",
        ],
      },
      { type: "p", text: "13 currencies: PLN, EUR, USD, GBP, CAD, AUD, CHF, SEK, NOK, DKK, CZK, BRL and JPY. Each product and button has its own currency. The lowest price is 2.00, or 200 for JPY, which has no decimals. Totals are shown per currency and never converted." },
    ],
  },
  ...SELLER_GUIDE,
  {
    section: "Account",
    slug: "account",
    title: "Account and data",
    summary: "Your plan, your data and deleting your account.",
    blocks: [
      { type: "p", text: "\"Account\" shows your PLAN (Free, Pro or Network): on Free the two paid plans with \"Choose Pro\" and \"Choose Network\", on a paid plan \"Switch to Network\" or \"Switch to Pro\" and \"Manage plan\". It also has \"Stripe and session\" with \"Manage on Stripe\" (or \"Connect Stripe\") and \"Sign out\". BILLING below it lists your plan invoices, platform fee documents and credit notes with \"Billing details\" (see Invoices and receipts)." },
      { type: "h", text: "Download your data" },
      { type: "p", text: "\"Download data\" saves everything stored about your account on quickpay and quickshop as one JSON file, `quickpay-data.json`: servers, websites, sales, shops, orders and purchases." },
      { type: "h", text: "Delete your account" },
      { type: "p", text: "Under DANGER ZONE, \"Delete account\" deletes your quickpay and quickshop account together. First resolve anything listed under \"Before you can delete your account\":" },
      {
        type: "table",
        head: ["Blocker", "How to resolve"],
        rows: [
          ["You receive payouts for a Discord server", "Hand payouts over to another account, or ask the server owner to claim them."],
          ["You own a quickshop store", "Delete the shop on quickshop first."],
          ["Your paid plan is still active", "Cancel it with \"Manage plan\"; you can delete the account once the subscription has ended."],
          ["Sales with an open Stripe dispute", "Wait until Stripe closes the dispute."],
          ["Payout requests still pending", "Wait until they are paid or rejected."],
          ["A website still has an active subscription", "Cancel the website subscription first."],
        ],
      },
      { type: "p", text: "Then type the phrase shown (`DELETE <your Discord username>`) and click \"Delete forever\". If you signed in more than 10 minutes ago, quickpay asks you to sign in with Discord again first." },
      {
        type: "list",
        items: [
          "Deleted at once: your Discord sign-in and its tokens, every session on quickpay and quickshop, plugin API keys, memberships in other people's shops, shop invites, pending notices, and your name, email, avatar and Discord username. Website names, webhooks and return addresses are cleared and your checkout buttons stop selling.",
          "Kept without your name or email: sales, orders, refunds, disputes, payout handover history and withdrawals, because accounting, tax and chargeback rules require them. They stay linked to an anonymous account number and your Stripe ids, so late refunds and disputes still work.",
          "Your Stripe account itself is not closed. Close it in Stripe if you no longer need it.",
        ],
      },
    ],
  },
  {
    section: "Account",
    slug: "buyers",
    title: "For buyers",
    summary: "Paying, finding your purchase and getting help.",
    blocks: [
      { type: "p", text: "You buy from the seller of the server or website, who is responsible for the purchase and its delivery. quickpay runs the checkout and Stripe processes the payment; quickpay never sees your card." },
      {
        type: "list",
        items: [
          "In Discord, everything you bought in a server is in `/purchases` there, including codes and the seller's message.",
          "If a payment link expired, no charge was made. Run `/buy` again for a new one.",
          "Roles bought for a limited time end on the date shown, and the bot DMs you when they do.",
          "Stripe's receipt, and the invoice when the seller issues them, come from the seller's Stripe account. In Discord, the bot's DM after buying has buttons for both. For an invoice with your business details, refunds, delivery problems or questions about what you bought, contact the seller: the server's staff or the website's support.",
        ],
      },
    ],
  },
];
