'use strict';

require('json5/lib/register');

const defaultSettings = {
        prefix: '!',
        discord: {
            token: '',
            adminId: '',
            applicationId: '',
            activityMessage: '',
        },
        jabber: {
            userJid: '',
            userPass: '',
            showPresence: true,
            reconnectIntervalSec: 600,
            stanzaErrorsChannelId: '',
        },
        roomList: [],
    },
    /**
     * @param {string} path
     * @return {defaultSettings}
     */
    load = function(path) {
        const loadedSettings = require(path);

        const roomsSettings = {
            roomByJid: new Map,
            roomByChannel: new Map,
        };
        for (let i = 0; i < loadedSettings.roomList.length; i++) {
            if (typeof loadedSettings.roomList[i].showPresence !== 'boolean') {
                loadedSettings.roomList[i].showPresence = loadedSettings.jabber.showPresence;
            }
            if (!loadedSettings.roomList[i].stanzaErrorsChannelId) {
                loadedSettings.roomList[i].stanzaErrorsChannelId = loadedSettings.jabber.stanzaErrorsChannelId;
            }

            roomsSettings.roomByJid.set(loadedSettings.roomList[i].roomJid, loadedSettings.roomList[i]);
            roomsSettings.roomByChannel.set(loadedSettings.roomList[i].roomChannelId, loadedSettings.roomList[i]);
        }

        return Object.assign({}, defaultSettings, loadedSettings, roomsSettings);
    }
;

module.exports = {
    load,
    SYNC: {
        BOTH: 'both',
        TO_DISCORD: 'to_discord',
        TO_JABBER: 'to_jabber',
    },
};