'use strict';

const Debug = require('debug'),
    LogDebug = Debug('debug:discord'),
    /**
     * If first argument of `debug` is an Error instance then `debug` won't show it's other
     * properties like statusCode or statusMessage in `discord.io`.
     * Therefore, we send Error in the second argument.
     */
    LogError = ((debug) => {
        return function() {
            const args = Array.prototype.slice.call(arguments);
            if (arguments[0] instanceof Error) {
                args.unshift('');
            }

            debug.apply(this, args);
        };
    })(Debug('error:discord'))
;
const { Client, Collection, Events, GatewayIntentBits, Partials, PermissionFlagsBits } = require('discord.js');
const path = require('node:path');
const fs = require('node:fs');

class Rem {

    constructor(token) {
        this._token = token;
        this._client = new Client({
            intents: [
                GatewayIntentBits.Guilds, GatewayIntentBits.DirectMessages, GatewayIntentBits.GuildMessages,
                GatewayIntentBits.MessageContent,
            ],
            partials: [
                Partials.Channel,
            ],
        });
        this.loadCommands();

        this.logError = LogError;
        this.logDebug = LogDebug;
    }

    loadCommands() {
        this._client.commands = new Collection();
        const commandsPath = path.join(__dirname, 'commands');
        const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));

        for (const file of commandFiles) {
            const filePath = path.join(commandsPath, file);
            const command = require(filePath);
            this._client.commands.set(command.data.name, command);
        }

        this._client.on(Events.InteractionCreate, async interaction => {
            if (!interaction.isChatInputCommand()) {
                return;
            }

            const command = this._client.commands.get(interaction.commandName);
            if (!command) {
                return;
            }

            try {
                await command.execute(interaction);
            }
            catch (error) {
                LogError(error);
                await interaction.reply({ content: 'There was an error while executing this command!', ephemeral: true });
            }
        });
    }

    connect() {
        return this._client.login(this._token)
            .catch(error => {
                LogError(error);

                throw 'Discord authentication failed.';
            });
    }

    getClient() {
        return this._client;
    }

    send(toChannelID, message) {
        return new Promise((resolve) => {
            const channel = this._client.channels.cache.get(toChannelID);
            if (channel && (channel.isTextBased() || channel.isDMBased())) {
                resolve(channel.send(message));
            }

            throw { 'error': 'send(): Can\'t send message', channel, toChannelID, message };
        });
    }

    async sendDM(userId, string) {
        const user = await this._client.users.fetch(userId);
        if (user) {
            return user.createDM().then((dm) => {
                return dm.send(string);
            });
        }

        throw { 'error': 'sendDM(): Can\'t send DM', userId, string };
    }

    /**
     * Send message via channel webhook to set jabber nickname as sender.
     * Promise rejects if there is not at least one webhook or no permission MANAGE_WEBHOOKS.
     *
     * @param fromNickname
     * @param toChannelID
     * @param message
     */
    sendAs(fromNickname, toChannelID, message) {
        return new Promise((resolve) => {
            const channel = this._client.channels.cache.get(toChannelID);

            if (channel && channel.isTextBased()) {
                /**
                 * @type {Promise<Collection<Snowflake, Webhook>>}
                 */
                const hooksPromise = channel.fetchWebhooks()
                    .then(hooks => {
                        const hook = hooks.first();

                        if (hook) {
                            /**
                             * @type {Webhook}
                             */
                            return hook.send(message, { username: fromNickname });
                        }
                        else {
                            return channel.createWebhook('Rem the XMPPBridge', {
                                avatar: 'https://cdn.discordapp.com/app-icons/197985373765238784/ce046b0d283795097a948a2e3e29f436.png',
                            })
                                .then(() => {
                                    return this.sendAs(fromNickname, toChannelID, message);
                                })
                                .catch((error) => {
                                    throw { 'error': 'HookNotFoundException', 'reason': error };
                                });
                        }
                    })
                ;
                resolve(hooksPromise);
            }

            throw { 'error': 'sendAs(): Can\'t send message', fromNickname, toChannelID, message };
        });
    }

    // https://discordapp.com/developers/docs/resources/channel#message-formatting
    /**
     * Replace mention code (like <@1231>) with names
     * @param string  text with mentions
     * @param message Message object to obtain guild info
     * @returns Promise
     */
    async fixMessage(string, message) {
        let result;
        // Work with the smiles <:mmLol:234065305956122626> → https://cdn.discordapp.com/emojis/234065305956122626.png
        result = string.replace(/<:(\w+):(\d+)>/g, 'https://cdn.discordapp.com/emojis/$2.png?$1');

        // Replace Snowflakes with the names if applicable
        const replaceShowflakes = async (match, RID, NID, UID, CID) => {
            if (CID) {
                const channel = this._client.channels.cache.get(CID);
                if (channel) {
                    return '#' + channel.name;
                }
            }
            if (RID || NID || UID) {
                const guild = message.guild;
                if (guild) {
                    if (RID) {
                        const role = guild.roles.cache.get(RID);
                        if (role) {
                            return '@' + role.name;
                        }
                    }
                    if (NID || UID) {
                        const guildMember = await guild.members.fetch(NID || UID);
                        if (guildMember) {
                            return '@' + (guildMember.nickname || guildMember.user.tag);
                        }
                    }
                }
            }

            return match;
        };

        let match, replacement;
        const re = /<@&(\d+)>|<@!(\d+)>|<@(\d+)>|<#(\d+)>/,
            regex = new RegExp(re, 'g')
        ;
        do {
            match = regex.exec(result);
            if (match) {
                replacement = await replaceShowflakes(...match);
                result = result.replace(re, replacement);
            }
        } while (match);

        return result;
    }

    /**
     * Get attachments as string
     *
     * @type {Message} https://discord.js.org/#/docs/main/stable/class/Message?scrollTo=attachments
     */
    getAttachmentsLinks(message) {
        let result = '';

        message.attachments.forEach((attachment) => {
            result += '\n' + attachment.url
                + ' (' + (attachment.size / 1024).toFixed(1) + 'Kb';

            if (attachment.width) {
                result += ', ' + attachment.width + '×' + attachment.height;
            }

            result += ')';
        });

        return result;
    }

    editChannel(channelId, topic, byNickname) {
        const ch = this._client.channels.cache.get(channelId);
        if (ch) {
            ch.setTopic(topic, byNickname ? `sets by ${byNickname}` : '')
                .catch(this.logError);
        }
    }

    canEditChannel(channelId) {
        const ch = this._client.channels.cache.get(channelId);
        /** @type {GuildChannel|undefined}*/
        if (ch) {
            const permissions = ch.permissionsFor(this._client.user);
            /** @type {Permissions|undefined}*/
            return permissions && permissions.has(PermissionFlagsBits.ManageWebhooks);
        }

        return false;
    }
}

module.exports = Rem;