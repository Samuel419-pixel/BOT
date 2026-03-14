// group-whatsapp-bot.js
const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const fs = require('fs');
const path = require('path');

class WhatsAppGroupBot {
    constructor() {
        this.client = new Client({
            authStrategy: new LocalAuth(),
            puppeteer: {
                args: ['--no-sandbox', '--disable-setuid-sandbox']
            }
        });
        
        // Group settings storage
        this.groupSettings = new Map();
        this.welcomeMessages = new Map();
        this.badWords = ['spam', 'abuse', 'curse']; // Add your bad words here
        this.adminContacts = ['919876543210@c.us']; // Add admin phone numbers
        
        this.setupEventHandlers();
        this.loadGroupSettings();
    }
    
    setupEventHandlers() {
        this.client.on('qr', (qr) => {
            console.log('Scan QR code:');
            qrcode.generate(qr, { small: true });
        });
        
        this.client.on('ready', () => {
            console.log('WhatsApp Group Bot is ready!');
            this.initializeGroups();
        });
        
        this.client.on('message', async (message) => {
            await this.handleMessage(message);
        });
        
        this.client.on('group_join', async (notification) => {
            await this.handleGroupJoin(notification);
        });
        
        this.client.on('group_leave', async (notification) => {
            await this.handleGroupLeave(notification);
        });
        
        this.client.on('group_update', async (notification) => {
            await this.handleGroupUpdate(notification);
        });
    }
    
    async initializeGroups() {
        try {
            const chats = await this.client.getChats();
            const groups = chats.filter(chat => chat.isGroup);
            
            console.log(`Found ${groups.length} groups:`);
            groups.forEach(group => {
                console.log(`- ${group.name} (${group.id._serialized})`);
                
                // Initialize settings for each group
                if (!this.groupSettings.has(group.id._serialized)) {
                    this.groupSettings.set(group.id._serialized, {
                        welcomeEnabled: true,
                        antiSpam: true,
                        filterBadWords: true,
                        autoRespond: true,
                        adminOnly: false,
                        muteNotifications: false,
                        lastMessage: {},
                        messageCount: 0
                    });
                }
            });
        } catch (error) {
            console.error('Error initializing groups:', error);
        }
    }
    
    async handleMessage(message) {
        try {
            const chat = await message.getChat();
            const isGroup = chat.isGroup;
            const sender = await message.getContact();
            
            // Get group settings
            const groupId = isGroup ? chat.id._serialized : null;
            const settings = groupId ? this.groupSettings.get(groupId) : null;
            
            // Log message
            this.logMessage(message, chat, sender, isGroup);
            
            // Check if user is admin
            const isAdmin = this.adminContacts.includes(message.author || message.from);
            
            // Handle commands (including group commands)
            if (message.body.startsWith('!')) {
                await this.handleCommands(message, chat, isGroup, isAdmin, settings);
                return;
            }
            
            // Only process in groups if settings allow
            if (isGroup && settings) {
                // Anti-spam protection
                if (settings.antiSpam) {
                    if (await this.checkSpam(message, chat, settings)) {
                        return;
                    }
                }
                
                // Bad word filter
                if (settings.filterBadWords) {
                    if (await this.checkBadWords(message, chat, isAdmin)) {
                        return;
                    }
                }
                
                // Auto-respond to mentions
                if (message.mentionedIds && message.mentionedIds.includes(this.client.info.wid._serialized)) {
                    await this.handleMention(message, chat);
                }
                
                // Auto-respond to keywords (if enabled)
                if (settings.autoRespond) {
                    await this.autoRespond(message, chat);
                }
            }
            
            // Handle private messages
            if (!isGroup) {
                await this.handlePrivateMessage(message, sender);
            }
            
        } catch (error) {
            console.error('Error handling message:', error);
        }
    }
    
    async handleCommands(message, chat, isGroup, isAdmin, settings) {
        const cmd = message.body.toLowerCase().split(' ')[0];
        const args = message.body.slice(cmd.length).trim();
        
        // Group management commands
        if (isGroup) {
            switch(cmd) {
                case '!grouphelp':
                    await this.sendGroupHelp(message, chat);
                    break;
                    
                case '!groupinfo':
                    await this.sendGroupInfo(message, chat);
                    break;
                    
                case '!members':
                    await this.listGroupMembers(message, chat);
                    break;
                    
                case '!admins':
                    await this.listGroupAdmins(message, chat);
                    break;
                    
                case '!tagall':
                    if (isAdmin) {
                        await this.tagAllMembers(message, chat);
                    } else {
                        await message.reply('❌ Only admins can use this command.');
                    }
                    break;
                    
                case '!welcome':
                    if (isAdmin) {
                        await this.toggleWelcome(message, chat, args);
                    }
                    break;
                    
                case '!setwelcome':
                    if (isAdmin) {
                        await this.setWelcomeMessage(message, chat, args);
                    }
                    break;
                    
                case '!antispam':
                    if (isAdmin) {
                        await this.toggleAntiSpam(message, chat);
                    }
                    break;
                    
                case '!filter':
                    if (isAdmin) {
                        await this.toggleBadWordFilter(message, chat);
                    }
                    break;
                    
                case '!mute':
                    if (isAdmin) {
                        await this.toggleMute(message, chat);
                    }
                    break;
                    
                case '!kick':
                    if (isAdmin) {
                        await this.kickMember(message, chat, args);
                    }
                    break;
                    
                case '!promote':
                    if (isAdmin) {
                        await this.promoteMember(message, chat, args);
                    }
                    break;
                    
                case '!demote':
                    if (isAdmin) {
                        await this.demoteMember(message, chat, args);
                    }
                    break;
                    
                case '!groupstats':
                    if (isAdmin) {
                        await this.showGroupStats(message, chat);
                    }
                    break;
                    
                case '!poll':
                    if (isAdmin) {
                        await this.createPoll(message, chat, args);
                    }
                    break;
                    
                case '!announce':
                    if (isAdmin) {
                        await this.makeAnnouncement(message, chat, args);
                    }
                    break;
            }
        }
        
        // General commands (work in both groups and private)
        switch(cmd) {
            case '!help':
                await this.sendHelp(message, isGroup);
                break;
                
            case '!time':
                await message.reply(`🕐 Current time: ${new Date().toLocaleTimeString()}`);
                break;
                
            case '!date':
                await message.reply(`📅 Today's date: ${new Date().toLocaleDateString()}`);
                break;
                
            case '!joke':
                await this.sendJoke(message);
                break;
                
            case '!fact':
                await this.sendFact(message);
                break;
                
            case '!quote':
                await this.sendQuote(message);
                break;
                
            case '!weather':
                await message.reply("☁️ Weather feature requires API key. Check !help for more info.");
                break;
                
            case '!calc':
                await this.calculateMath(message, args);
                break;
        }
    }
    
    async handleGroupJoin(notification) {
        try {
            const chat = await this.client.getChatById(notification.chatId);
            const user = await this.client.getContactById(notification.recipientIds[0]);
            
            console.log(`${user.pushname} joined ${chat.name}`);
            
            // Get group settings
            const settings = this.groupSettings.get(chat.id._serialized);
            
            // Send welcome message if enabled
            if (settings && settings.welcomeEnabled) {
                const welcomeMsg = this.welcomeMessages.get(chat.id._serialized) || 
                    `Welcome @${user.id.user}! 🎉\n\nPlease read the group description and follow the rules.`;
                
                await chat.sendMessage(welcomeMsg, {
                    mentions: [user]
                });
            }
            
            // Update member count
            await this.updateGroupStats(chat);
            
        } catch (error) {
            console.error('Error handling group join:', error);
        }
    }
    
    async handleGroupLeave(notification) {
        try {
            const chat = await this.client.getChatById(notification.chatId);
            
            console.log(`Someone left ${chat.name}`);
            
            // Update member count
            await this.updateGroupStats(chat);
            
        } catch (error) {
            console.error('Error handling group leave:', error);
        }
    }
    
    async handleGroupUpdate(notification) {
        try {
            const chat = await this.client.getChatById(notification.chatId);
            
            if (notification.subjectChanged) {
                console.log(`Group name changed to: ${chat.name}`);
                await chat.sendMessage(`📝 Group name changed to: ${chat.name}`);
            }
            
            if (notification.descriptionChanged) {
                console.log(`Group description updated`);
            }
            
        } catch (error) {
            console.error('Error handling group update:', error);
        }
    }
    
    async handleMention(message, chat) {
        const responses = [
            "👋 You called?",
            "🤖 Yes? How can I help?",
            "📢 I'm here!",
            "💬 Need assistance?",
            "👍 What's up?"
        ];
        
        const response = responses[Math.floor(Math.random() * responses.length)];
        await message.reply(response);
    }
    
    async autoRespond(message, chat) {
        const msg = message.body.toLowerCase();
        
        // Keyword-based responses
        if (msg.includes('hello') || msg.includes('hi')) {
            await message.reply('👋 Hello everyone!');
        }
        else if (msg.includes('thanks') || msg.includes('thank you')) {
            await message.reply("You're welcome! 🤗");
        }
        else if (msg.includes('bot') && msg.includes('good')) {
            await message.reply('😊 Thanks! I try my best!');
        }
    }
    
    async handlePrivateMessage(message, sender) {
        // Handle private chat messages
        const msg = message.body.toLowerCase();
        
        if (msg.includes('hello') || msg.includes('hi')) {
            await message.reply(`👋 Hello ${sender.pushname || 'there'}! How can I help you?`);
        }
    }
    
    // Group Commands Implementation
    
    async sendGroupHelp(message, chat) {
        const helpText = `*📚 Group Commands*\n\n` +
            `*General Commands:*\n` +
            `!groupinfo - Show group information\n` +
            `!members - List all members\n` +
            `!admins - List all admins\n` +
            `!groupstats - Show group statistics\n\n` +
            
            `*Admin Commands:*\n` +
            `!tagall - Mention all members\n` +
            `!welcome [on/off] - Toggle welcome messages\n` +
            `!setwelcome [message] - Set welcome message\n` +
            `!antispam [on/off] - Toggle anti-spam\n` +
            `!filter [on/off] - Toggle bad word filter\n` +
            `!mute [on/off] - Mute bot in group\n` +
            `!kick @user - Remove member (reply to their message)\n` +
            `!promote @user - Make admin\n` +
            `!demote @user - Remove admin\n` +
            `!poll [question] - Create a poll\n` +
            `!announce [message] - Make announcement\n\n` +
            
            `*General Bot Commands:*\n` +
            `!time - Current time\n` +
            `!joke - Random joke\n` +
            `!fact - Random fact\n` +
            `!quote - Random quote\n` +
            `!calc [expression] - Calculate math`;
        
        await message.reply(helpText);
    }
    
    async sendGroupInfo(message, chat) {
        const participants = chat.participants;
        const admins = participants.filter(p => p.isAdmin);
        const groupIcon = chat.groupMetadata?.desc ? '✅' : '❌';
        
        const infoText = `*📊 Group Information*\n\n` +
            `*Name:* ${chat.name}\n` +
            `*Description:* ${chat.groupMetadata?.desc || 'No description'}\n` +
            `*Created:* ${chat.groupMetadata?.creation?.toLocaleDateString() || 'Unknown'}\n` +
            `*Members:* ${participants.length}\n` +
            `*Admins:* ${admins.length}\n` +
            `*Group ID:* ${chat.id._serialized}\n` +
            `*Description Set:* ${groupIcon}`;
        
        await message.reply(infoText);
    }
    
    async listGroupMembers(message, chat) {
        const participants = chat.participants;
        let memberList = `*👥 Group Members (${participants.length})*\n\n`;
        
        // Get first 20 members to avoid message too long
        const limitedList = participants.slice(0, 20);
        
        for (let i = 0; i < limitedList.length; i++) {
            const contact = await this.client.getContactById(limitedList[i].id._serialized);
            const name = contact.pushname || contact.name || contact.number;
            const admin = limitedList[i].isAdmin ? '👑' : '';
            memberList += `${i + 1}. ${name} ${admin}\n`;
        }
        
        if (participants.length > 20) {
            memberList += `\n... and ${participants.length - 20} more members.`;
        }
        
        await message.reply(memberList);
    }
    
    async listGroupAdmins(message, chat) {
        const admins = chat.participants.filter(p => p.isAdmin);
        let adminList = `*👑 Group Admins (${admins.length})*\n\n`;
        
        for (let i = 0; i < admins.length; i++) {
            const contact = await this.client.getContactById(admins[i].id._serialized);
            const name = contact.pushname || contact.name || contact.number;
            adminList += `${i + 1}. ${name}\n`;
        }
        
        await message.reply(adminList);
    }
    
    async tagAllMembers(message, chat) {
        // Get all participants
        const participants = chat.participants;
        
        // Create mentions list
        const mentions = [];
        let text = '*📢 Attention Everyone!*\n\n';
        
        participants.forEach(p => {
            mentions.push(p.id._serialized);
            text += `@${p.id.user} `;
        });
        
        text += `\n\nMessage from: @${message.author?.split('@')[0] || message.from.split('@')[0]}`;
        mentions.push(message.author || message.from);
        
        await chat.sendMessage(text, { mentions });
    }
    
    async toggleWelcome(message, chat, args) {
        const settings = this.groupSettings.get(chat.id._serialized);
        
        if (args.toLowerCase() === 'on') {
            settings.welcomeEnabled = true;
            await message.reply('✅ Welcome messages enabled!');
        } else if (args.toLowerCase() === 'off') {
            settings.welcomeEnabled = false;
            await message.reply('❌ Welcome messages disabled!');
        } else {
            await message.reply(`Welcome messages are currently ${settings.welcomeEnabled ? 'ON' : 'OFF'}`);
        }
        
        this.saveGroupSettings();
    }
    
    async setWelcomeMessage(message, chat, args) {
        if (!args) {
            await message.reply('Please provide a welcome message.\nExample: !setwelcome Welcome @user to the group!');
            return;
        }
        
        this.welcomeMessages.set(chat.id._serialized, args);
        await message.reply('✅ Welcome message saved!');
        this.saveGroupSettings();
    }
    
    async toggleAntiSpam(message, chat) {
        const settings = this.groupSettings.get(chat.id._serialized);
        settings.antiSpam = !settings.antiSpam;
        await message.reply(`🛡️ Anti-spam ${settings.antiSpam ? 'enabled' : 'disabled'}`);
        this.saveGroupSettings();
    }
    
    async toggleBadWordFilter(message, chat) {
        const settings = this.groupSettings.get(chat.id._serialized);
        settings.filterBadWords = !settings.filterBadWords;
        await message.reply(`📝 Bad word filter ${settings.filterBadWords ? 'enabled' : 'disabled'}`);
        this.saveGroupSettings();
    }
    
    async toggleMute(message, chat) {
        const settings = this.groupSettings.get(chat.id._serialized);
        settings.muteNotifications = !settings.muteNotifications;
        await message.reply(`🔇 Bot notifications ${settings.muteNotifications ? 'muted' : 'unmuted'}`);
        this.saveGroupSettings();
    }
    
    async kickMember(message, chat, args) {
        // Check if replying to a message
        if (message.hasQuotedMsg) {
            const quoted = await message.getQuotedMessage();
            const memberId = quoted.author || quoted.from;
            
            try {
                await chat.removeParticipants([memberId]);
                await message.reply(`✅ Member removed from group.`);
            } catch (error) {
                await message.reply(`❌ Failed to remove member: ${error.message}`);
            }
        } else if (args) {
            // Try to extract phone number from args
            const phoneNumber = args.replace(/[^0-9]/g, '');
            if (phoneNumber) {
                try {
                    await chat.removeParticipants([`${phoneNumber}@c.us`]);
                    await message.reply(`✅ Member removed from group.`);
                } catch (error) {
                    await message.reply(`❌ Failed to remove member: ${error.message}`);
                }
            }
        } else {
            await message.reply('Please reply to a user\'s message or provide their phone number.');
        }
    }
    
    async promoteMember(message, chat, args) {
        if (message.hasQuotedMsg) {
            const quoted = await message.getQuotedMessage();
            const memberId = quoted.author || quoted.from;
            
            try {
                await chat.promoteParticipants([memberId]);
                await message.reply(`✅ Member promoted to admin.`);
            } catch (error) {
                await message.reply(`❌ Failed to promote member: ${error.message}`);
            }
        } else if (args) {
            const phoneNumber = args.replace(/[^0-9]/g, '');
            if (phoneNumber) {
                try {
                    await chat.promoteParticipants([`${phoneNumber}@c.us`]);
                    await message.reply(`✅ Member promoted to admin.`);
                } catch (error) {
                    await message.reply(`❌ Failed to promote member: ${error.message}`);
                }
            }
        } else {
            await message.reply('Please reply to a user\'s message or provide their phone number.');
        }
    }
    
    async demoteMember(message, chat, args) {
        if (message.hasQuotedMsg) {
            const quoted = await message.getQuotedMessage();
            const memberId = quoted.author || quoted.from;
            
            try {
                await chat.demoteParticipants([memberId]);
                await message.reply(`✅ Admin demoted to member.`);
            } catch (error) {
                await message.reply(`❌ Failed to demote member: ${error.message}`);
            }
        } else if (args) {
            const phoneNumber = args.replace(/[^0-9]/g, '');
            if (phoneNumber) {
                try {
                    await chat.demoteParticipants([`${phoneNumber}@c.us`]);
                    await message.reply(`✅ Admin demoted to member.`);
                } catch (error) {
                    await message.reply(`❌ Failed to demote member: ${error.message}`);
                }
            }
        } else {
            await message.reply('Please reply to a user\'s message or provide their phone number.');
        }
    }
    
    async showGroupStats(message, chat) {
        const settings = this.groupSettings.get(chat.id._serialized);
        const participants = chat.participants;
        const admins = participants.filter(p => p.isAdmin);
        
        // Calculate active members (simplified)
        const now = Date.now();
        let activeCount = 0;
        
        const statsText = `*📈 Group Statistics*\n\n` +
            `*Total Members:* ${participants.length}\n` +
            `*Total Admins:* ${admins.length}\n` +
            `*Messages Today:* ${settings.messageCount || 0}\n` +
            `*Welcome Messages:* ${settings.welcomeEnabled ? '✅' : '❌'}\n` +
            `*Anti-Spam:* ${settings.antiSpam ? '✅' : '❌'}\n` +
            `*Bad Word Filter:* ${settings.filterBadWords ? '✅' : '❌'}\n` +
            `*Bot Status:* ${settings.muteNotifications ? '🔇' : '🔊'}`;
        
        await message.reply(statsText);
    }
    
    async createPoll(message, chat, args) {
        if (!args) {
            await message.reply('Please provide a poll question.\nExample: !poll What is your favorite color?');
            return;
        }
        
        const pollOptions = [
            '1️⃣ Option 1',
            '2️⃣ Option 2',
            '3️⃣ Option 3',
            '4️⃣ Option 4'
        ];
        
        const pollText = `*📊 Poll: ${args}*\n\n` +
            `${pollOptions.join('\n')}\n\n` +
            `React with the corresponding number to vote!`;
        
        const pollMessage = await chat.sendMessage(pollText);
        
        // Add reactions
        await pollMessage.react('1️⃣');
        await pollMessage.react('2️⃣');
        await pollMessage.react('3️⃣');
        await pollMessage.react('4️⃣');
    }
    
    async makeAnnouncement(message, chat, args) {
        if (!args) {
            await message.reply('Please provide an announcement message.');
            return;
        }
        
        const participants = chat.participants;
        const mentions = participants.map(p => p.id._serialized);
        
        const announcement = `*📢 ANNOUNCEMENT*\n\n${args}\n\n- From: Admin`;
        
        await chat.sendMessage(announcement, { mentions });
    }
    
    // General Commands
    
    async sendHelp(message, isGroup) {
        let helpText = `*🤖 Bot Commands*\n\n` +
            `*General Commands:*\n` +
            `!time - Show current time\n` +
            `!date - Show today's date\n` +
            `!joke - Tell a random joke\n` +
            `!fact - Share an interesting fact\n` +
            `!quote - Random inspirational quote\n` +
            `!calc [expression] - Calculate math\n` +
            `!weather [city] - Check weather (API required)\n\n`;
        
        if (isGroup) {
            helpText += `*Group Commands:*\n` +
                `!grouphelp - Show group commands\n` +
                `!groupinfo - Show group information\n` +
                `!members - List all members\n` +
                `!admins - List all admins\n`;
        }
        
        await message.reply(helpText);
    }
    
    async sendJoke(message) {
        const jokes = [
            "Why don't scientists trust atoms? Because they make up everything!",
            "What do you call a fake noodle? An impasta!",
            "Why did the scarecrow win an award? He was outstanding in his field!",
            "What do you call a bear with no teeth? A gummy bear!",
            "Why don't eggs tell jokes? They'd crack each other up!",
            "What do you call a sleeping bull? A bulldozer!",
            "Why did the math book look sad? Because it had too many problems!"
        ];
        
        const joke = jokes[Math.floor(Math.random() * jokes.length)];
        await message.reply(`😂 *Joke:*\n\n${joke}`);
    }
    
    async sendFact(message) {
        const facts = [
            "Honey never spoils. Archaeologists found 3000-year-old honey in Egyptian tombs!",
            "Octopuses have three hearts and blue blood!",
            "Bananas are technically berries, while strawberries aren't!",
            "A day on Venus is longer than its year!",
            "The Eiffel Tower can be 15 cm taller during summer!",
            "Cows have best friends and get stressed when separated!",
            "The shortest war in history lasted only 38 minutes!"
        ];
        
        const fact = facts[Math.floor(Math.random() * facts.length)];
        await message.reply(`💡 *Did You Know?*\n\n${fact}`);
    }
    
    async sendQuote(message) {
        const quotes = [
            { text: "The only way to do great work is to love what you do.", author: "Steve Jobs" },
            { text: "Life is what happens when you're busy making other plans.", author: "John Lennon" },
            { text: "The future belongs to those who believe in the beauty of their dreams.", author: "Eleanor Roosevelt" },
            { text: "Success is not final, failure is not fatal.", author: "Winston Churchill" },
            { text: "Be the change you wish to see in the world.", author: "Mahatma Gandhi" }
        ];
        
        const quote = quotes[Math.floor(Math.random() * quotes.length)];
        await message.reply(`*"${quote.text}"*\n\n- ${quote.author}`);
    }
    
    async calculateMath(message, expression) {
        if (!expression) {
            await message.reply('Please provide a math expression.\nExample: !calc 2 + 2 * 3');
            return;
        }
        
        try {
            // Remove any potentially harmful characters
            const sanitized = expression.replace(/[^0-9+\-*/()\s.]/g, '');
            
            if (!sanitized) {
                await message.reply('Invalid expression.');
                return;
            }
            
            // Safe evaluation
            const result = Function('"use strict";return (' + sanitized + ')')();
            
            if (isFinite(result)) {
                await message.reply(`📐 *Result:* ${result}`);
            } else {
                await message.reply('Invalid calculation.');
            }
        } catch (error) {
            await message.reply('❌ Error calculating. Please check your expression.');
        }
    }
    
    // Utility Functions
    
    async checkSpam(message, chat, settings) {
        const sender = message.author || message.from;
        const now = Date.now();
        
        // Simple spam detection
        if (settings.lastMessage[sender]) {
            const timeDiff = now - settings.lastMessage[sender].time;
            const sameMessage = settings.lastMessage[sender].text === message.body;
            
            if (timeDiff < 2000 || (sameMessage && timeDiff < 10000)) {
                await message.delete(true); // Try to delete spam message
                await chat.sendMessage(`⚠️ @${sender.split('@')[0]} please don't spam!`, {
                    mentions: [sender]
                });
                return true;
            }
        }
        
        settings.lastMessage[sender] = {
            text: message.body,
            time: now
        };
        
        settings.messageCount = (settings.messageCount || 0) + 1;
        return false;
    }
    
    async checkBadWords(message, chat, isAdmin) {
        if (isAdmin) return false; // Don't filter admins
        
        const msg = message.body.toLowerCase();
        
        for (const word of this.badWords) {
            if (msg.includes(word.toLowerCase())) {
                await message.delete(true);
                await chat.sendMessage(`⚠️ Please avoid using inappropriate language.`);
                return true;
            }
        }
        
        return false;
    }
    
    async updateGroupStats(chat) {
        const settings = this.groupSettings.get(chat.id._serialized);
        if (settings) {
            // Update stats as needed
            this.saveGroupSettings();
        }
    }
    
    logMessage(message, chat, sender, isGroup) {
        const type = isGroup ? '📢 GROUP' : '💬 PRIVATE';
        const chatName = isGroup ? chat.name : 'Private Chat';
        const senderName = sender.pushname || sender.name || sender.number;
        
        console.log(`${type} | ${chatName} | ${senderName}: ${message.body}`);
        
        // Save to log file (optional)
        const logEntry = `${new Date().toISOString()} | ${type} | ${chatName} | ${senderName}: ${message.body}\n`;
        fs.appendFileSync('chat_log.txt', logEntry);
    }
    
    saveGroupSettings() {
        const settings = {
            groupSettings: Array.from(this.groupSettings.entries()),
            welcomeMessages: Array.from(this.welcomeMessages.entries())
        };
        
        fs.writeFileSync('group_settings.json', JSON.stringify(settings, null, 2));
    }
    
    loadGroupSettings() {
        try {
            if (fs.existsSync('group_settings.json')) {
                const data = fs.readFileSync('group_settings.json', 'utf8');
                const settings = JSON.parse(data);
                
                this.groupSettings = new Map(settings.groupSettings);
                this.welcomeMessages = new Map(settings.welcomeMessages);
                
                console.log('Group settings loaded successfully.');
            }
        } catch (error) {
            console.error('Error loading group settings:', error);
        }
    }
    
    start() {
        this.client.initialize();
    }
}

// Create and start the bot
const bot = new WhatsAppGroupBot();
bot.start();

// Handle graceful shutdown
process.on('SIGINT', async () => {
    console.log('\nSaving settings and shutting down...');
    bot.saveGroupSettings();
    await bot.client.destroy();
    process.exit(0);
});