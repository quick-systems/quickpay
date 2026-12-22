import common from "./common.js";
import home from "./home.js";
import overview from "./overview.js";
import websites from "./websites.js";
import guild from "./guild.js";
import guildProducts from "./guild-products.js";
import subscriptions from "./subscriptions.js";
import sales from "./sales.js";
import account from "./account.js";
import affiliates from "./affiliates.js";
import tips from "./tips.js";
import editors from "./editors.js";
import setup from "./setup.js";
import team from "./team.js";
import customers from "./customers.js";
import developers from "./developers.js";
import api from "./api.js";

export const PL_AREAS = { common, home, overview, websites, guild, guildProducts, subscriptions, sales, account, affiliates, tips, editors, setup, team, customers, developers };

export const PL_MESSAGES = Object.freeze(Object.assign({}, ...Object.values(PL_AREAS)));

export const PL_API = Object.freeze({ ...api });
