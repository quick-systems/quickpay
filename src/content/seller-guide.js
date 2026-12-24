// The seller guide in /docs: running a shop on your own Stripe account. General guidance, not legal or tax advice.

export const SELLER_GUIDE = [
  {
    section: "Seller guide",
    slug: "seller-account",
    title: "Keep your Stripe account healthy",
    summary: "You are the merchant: what Stripe expects from you.",
    blocks: [
      { type: "p", text: "Every payment is made on your own Stripe account, so you are the merchant: the buyer's bank statement shows your business, Stripe's receipt comes from you, and refunds, disputes and their fees come out of your Stripe balance. quickpay runs the checkout and delivers the goods, but the account and its standing are yours." },
      {
        type: "list",
        items: [
          "Finish verification and keep it current. When Stripe asks for more details, \"Payouts\" shows \"Setup unfinished\" and Stripe emails you; until you answer, Stripe can pause payments or payouts.",
          "Describe what you really sell. Stripe reviews accounts against their business description and website, so name your Discord server or site and the kind of goods, for example \"Discord roles and game server ranks\".",
          "Give buyers a way to reach you: a support email or Discord channel in your Stripe public details, and a short refund policy where people buy.",
          "Set a recognisable statement descriptor in your Stripe settings, so buyers recognise the charge on their statement instead of disputing it.",
          "Check Stripe's list of restricted and prohibited businesses before you sell something unusual. It includes in-game currency or items for a game you do not operate, and games of chance such as paid raffles or giveaways with a prize.",
          "Expect questions when your sales jump, for example after a big launch. Answering Stripe quickly keeps payouts flowing.",
          "Keep enough in your Stripe balance for refunds. If the balance goes negative, Stripe takes it from later payments and, where it can, from your bank account.",
          "Turn on two-factor authentication for your Stripe and Discord accounts, and only add people you trust to your Stripe team.",
        ],
      },
      { type: "note", text: "Stripe decides on verification, reviews and payouts. quickpay cannot speed them up or override them; contact Stripe support from your Stripe Dashboard." },
    ],
  },
  {
    section: "Seller guide",
    slug: "seller-payment-methods",
    title: "Payment methods",
    summary: "Which ways to pay to turn on, and where.",
    blocks: [
      { type: "p", text: "quickpay never picks payment methods itself. Every checkout, in Discord and on your websites, offers what is turned on in your own Stripe account, and Stripe shows each buyer the ones that fit the price's currency, the amount and the buyer's country. \"How buyers can pay\" on \"Payouts\" lists what is on." },
      {
        type: "steps",
        items: [
          "On \"Payouts\", click \"Turn on more in Stripe\". It opens Settings, Payment methods in your Stripe Dashboard. If you see more than one configuration there, pick the one for quickpay.",
          "Turn on the methods your buyers use. Stripe may ask for more details before a method is active; until then quickpay lists it under \"Turned on, waiting for Stripe\".",
          "Price in the currency the method needs. A method that does not support a product's currency is simply not shown for it.",
        ],
      },
      {
        type: "table",
        head: ["Method", "Good to know"],
        rows: [
          ["Cards, Apple Pay, Google Pay, Link", "Apple Pay and Google Pay come with cards. On your websites they need your domain registered on your Stripe account, which quickpay does on the first checkout."],
          ["BLIK, Przelewy24", "Popular in Poland. BLIK takes prices in PLN only. Refunds are not instant: BLIK refunds can take up to two hours to reach the buyer's bank."],
          ["iDEAL | Wero, Bancontact, EPS", "Bank payments popular in the Netherlands, Belgium and Austria, for prices in EUR."],
          ["Klarna and other pay later methods", "The buyer pays the provider later and you are paid as usual. The provider decides disputes."],
          ["SEPA Direct Debit and other debits", "The money arrives days later. quickpay delivers once Stripe confirms the payment, and a debit can still be reversed by the buyer's bank."],
          ["PayPal", "Not available for quickpay checkouts: Stripe does not offer PayPal for payments made directly on a seller's account."],
        ],
      },
      { type: "note", text: "Bank and wallet methods send the buyer to their bank's page and back. If they cancel there, the popup on your site shows \"Checkout canceled\" with \"Try again\", and nothing is charged." },
    ],
  },
  {
    section: "Seller guide",
    slug: "seller-refunds",
    title: "Refunds",
    summary: "When to refund, and what it costs.",
    blocks: [
      { type: "p", text: "A refund is almost always cheaper than a dispute: a dispute costs a fee on top of the payment and counts against your account, a refund does not. If a buyer did not get what they paid for, or clearly made a mistake, refund quickly. See Refunds and disputes for what a refund does to roles, codes and webhooks." },
      {
        type: "list",
        items: [
          "Refund from \"Sales\", from the server's \"Orders\" or from your Stripe Dashboard. quickpay notices refunds made in Stripe too.",
          "Stripe does not give back its processing fee when you refund. quickpay returns its platform fee when the payment carried one.",
          "The money comes from your Stripe balance. When the balance is too low, a card refund waits until it is covered; refunds for other methods fail and you have to pay the buyer back another way.",
          "Buyers usually see a card refund within 5 to 10 business days, depending on their bank. Bank methods such as BLIK refund to the bank account.",
          "Rarely a refund fails, for example to a closed bank account. Stripe then puts the money back in your balance and shows the refund as failed in your Dashboard, and you have to pay the buyer back another way. The sale stays marked refunded in quickpay.",
          "A delivered code cannot be taken back. Decide your policy for keys and downloads before you sell them.",
        ],
      },
      { type: "h", text: "Write a refund policy" },
      { type: "p", text: "Say what can be refunded and when, for example \"Roles can be refunded within 14 days if unused\", and show it where people buy: in the product description, a pinned message or your website. A clear policy helps buyers, and it is evidence if a buyer disputes a payment anyway." },
      { type: "note", text: "Consumer law in the buyer's country can give them rights beyond your policy, for example to cancel online purchases. Check the rules that apply to you." },
    ],
  },
  {
    section: "Seller guide",
    slug: "seller-disputes",
    title: "Disputes and chargebacks",
    summary: "What happens when a buyer disputes a payment, and how to answer.",
    blocks: [
      { type: "p", text: "A dispute, or chargeback, is the buyer asking their bank to take a payment back. Stripe takes the disputed amount and usually a dispute fee from your balance right away, notifies you by email and in the Dashboard, and gives you a deadline to answer. quickpay holds anything not yet delivered for the order and posts the Disputes alert." },
      {
        type: "steps",
        items: [
          "Open the dispute under Payments, Disputes in your Stripe Dashboard and note the reason and the deadline, usually 7 to 21 days. Some disputes start as an inquiry or an early fraud warning; answer those too.",
          "Decide. If the buyer is right, accept the dispute: it closes at once and you cannot send evidence later. While a dispute is open you cannot refund the payment separately.",
          "Otherwise gather evidence that answers the reason given, nothing more. Banks read many disputes; short, factual and in order of events works best.",
          "Send it once, before the deadline. Stripe forwards the response at once and you cannot edit it or add files afterwards, so combine everything of one kind into one file.",
          "Wait for the bank. A decision usually takes 2 to 3 months. Won, the money comes back and quickpay releases the hold; lost, the order ends like a refund.",
        ],
      },
      { type: "h", text: "Evidence for Discord and digital goods" },
      {
        type: "list",
        items: [
          "The sale from \"Sales\" or \"Orders\": date, amount, product, the buyer's email and Discord ID, delivery status and when it was delivered.",
          "Proof the buyer used what they bought: messages they posted in a paid channel, their activity after the purchase, a key that was activated.",
          "Your conversation with the buyer, the refund policy they saw and the product description.",
          "For \"unrecognised\" or fraud claims: anything that ties the buyer to the payment, such as the same email or Discord account buying before without a dispute.",
        ],
      },
      { type: "p", text: "Card networks watch how many of your payments turn into disputes. Stripe treats dispute activity above 0.75% as excessive, and a sudden spike can cause trouble earlier. Every dispute counts, won or lost, so preventing them matters more than winning them." },
      { type: "note", text: "PayPal, Klarna and some bank methods have their own dispute rules and deadlines. Use the deadline Stripe shows for each dispute." },
    ],
  },
  {
    section: "Seller guide",
    slug: "seller-fraud",
    title: "Fraud, Radar and 3D Secure",
    summary: "Keep stolen cards away from your shop.",
    blocks: [
      { type: "p", text: "Digital goods attract stolen cards because they are delivered instantly. The real cardholder later disputes the payment as fraud, and you lose the money and pay the dispute fee." },
      {
        type: "list",
        items: [
          "Stripe Radar screens every card payment on your account with its default rules. In your Stripe Dashboard, Radar shows each payment's risk and lets you review or block. Custom rules depend on your Radar plan.",
          "Payments Radar sends to review are paid and delivered like any other. Check the review queue in Stripe regularly and refund anything you do not trust.",
          "3D Secure asks the buyer's bank to confirm the payment, for example in their banking app. Stripe Checkout runs it whenever the bank or the law requires it, and Radar rules can request it more often. A fraud dispute on a payment that passed 3D Secure usually becomes the bank's loss, not yours, but that is never guaranteed.",
          "An early fraud warning means the card's bank already suspects fraud. Refunding a small payment right away usually costs less than the dispute that tends to follow.",
          "Watch for many failed payments in a row, many purchases from new accounts at once, or one buyer paying with several cards. quickpay limits how fast one buyer can start checkouts.",
        ],
      },
      { type: "note", text: "Never deliver anything before \"Sales\" shows the payment. quickpay only delivers once Stripe confirms the money, so a screenshot or a \"payment sent\" message proves nothing." },
    ],
  },
  {
    section: "Seller guide",
    slug: "seller-discord",
    title: "Selling in Discord",
    summary: "What to sell, role delivery and the scams to expect.",
    blocks: [
      { type: "h", text: "What to sell" },
      {
        type: "list",
        items: [
          "Roles that unlock channels, perks or support, timed roles for subscriptions-like access, license keys and download links through unique codes or the delivery message.",
          "Say exactly what a role gives in the product description. \"VIP\" alone invites disputes; \"VIP: the #vip channels and a coloured name for 30 days\" does not.",
          "Follow Discord's Terms of Service and Community Guidelines and Stripe's restricted businesses list. If Discord removes your server, buyers lose what they paid for.",
        ],
      },
      { type: "h", text: "Role delivery" },
      {
        type: "list",
        items: [
          "Drag the quickpay role above every role you sell, and never sell a role with staff permissions; the bot refuses those.",
          "Before you announce a product, run `/buy` yourself to see the panel, and watch the first real sale in \"Orders\" until it shows \"Delivered\".",
          "Keep the paid role's permissions in one place. If you later give that role more, every past buyer gets it too.",
          "Tell buyers to keep their DMs open for the server, or to use `/purchases`, where codes and messages stay.",
        ],
      },
      { type: "h", text: "Scams to expect" },
      {
        type: "list",
        items: [
          "Fake payment screenshots or \"I paid, give me the role\". Only \"Sales\" and \"Orders\" count.",
          "Impersonators DMing your members with their own payment links. Tell members that payments only start with `/buy`, open `quickpay.kotelek.dev` and then Stripe's checkout.",
          "A buyer who gets access, then disputes. Keep the evidence listed in Disputes and chargebacks, and refund quickly when someone asks instead.",
          "Staff accounts taken over to change products or payouts. Use two-factor authentication, give Manage Server only to people who need it, and watch the payout changes under \"Settings\".",
        ],
      },
      { type: "note", text: "Never ask anyone for card details in Discord, and never take payments outside the checkout. Payments outside Stripe are not recorded, delivered or protected." },
    ],
  },
  {
    section: "Seller guide",
    slug: "seller-taxes",
    title: "Taxes",
    summary: "You are the seller, also for tax. Check your local rules.",
    blocks: [
      { type: "p", text: "Because payments land on your Stripe account, you are the seller of every sale, also for tax. quickpay does not add tax to your checkouts and does not file anything for you. This page explains the general ideas; it is not legal or tax advice, and the rules depend on where you live and where your buyers are." },
      {
        type: "list",
        items: [
          "Many sellers are private individuals without a company. Stripe accepts individual accounts, but in most places regular sales are income, and selling regularly can count as running a business that has to be registered.",
          "Income tax: what you earn from sales is usually taxable income, even if it is small. Keep track of it from the first sale.",
          "Sales tax and VAT: many places charge VAT, GST or sales tax on digital goods and services, sometimes from the first sale and sometimes only above a yearly threshold, and sometimes based on where the buyer is rather than where you are.",
          "Invoices: some places require an invoice for sales, especially to businesses. Invoices for buyers on \"Payouts\" makes Stripe issue one for every payment, with the buyer's business details when they give them.",
          "Records: keep the \"Sales\" CSV export and your Stripe reports (payments, fees, refunds and payouts). Stripe's fees and the quickpay platform fee are business costs you may be able to deduct.",
          "Stripe may report your payment volume to tax authorities where the law requires it, and may ask you for a tax ID.",
        ],
      },
      { type: "note", text: "Before you sell regularly, ask your local tax office or a tax adviser what applies to you: whether you need to register, which taxes to charge, and which records to keep. Stripe Tax can calculate tax on your Stripe account, but quickpay checkouts do not use it." },
    ],
  },
];
