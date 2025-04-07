import { REST, Routes } from 'discord.js';
import { SlashCommandBuilder } from 'discord.js';
import 'dotenv/config';

const token = process.env.TOKEN;
const clientId = process.env.CLIENT_ID || '';
const guildId = process.env.GUILD_ID;

if (!token || !guildId) {
	console.error('Missing required environment variables. Please check your .env file.');
	process.exit(1);
}

const commands = [
	new SlashCommandBuilder()
		.setName('namecampaign')
		.setDescription('Set the name of your DnD campaign and designate the DM')
		.addStringOption(option =>
			option.setName('name')
				.setDescription('The name of your campaign')
				.setRequired(true))
		.addUserOption(option =>
			option.setName('dm')
				.setDescription('The user who will be the DM')
				.setRequired(true)),
	
	new SlashCommandBuilder()
		.setName('deletecampaign')
		.setDescription('Remove the campaign name and DM designation'),
	
	new SlashCommandBuilder()
		.setName('summary')
		.setDescription('Get a summary of the current DnD session'),
	
	new SlashCommandBuilder()
		.setName('interval')
		.setDescription('Set the interval for automatic summaries')
		.addIntegerOption(option => 
			option.setName('minutes')
				.setDescription('Summary interval in minutes')
				.setRequired(true))
];

const rest = new REST({ version: '10' }).setToken(token);

// and deploy your commands!
(async () => {
	try {
		console.log(`Started refreshing ${commands.length} application (/) commands.`);

		// The put method is used to fully refresh all commands
		const data = await rest.put(
			Routes.applicationGuildCommands(clientId || await getClientId(), guildId),
			{ body: commands.map(command => command.toJSON()) },
		);

		console.log(`Successfully reloaded ${data.length} application (/) commands.`);
	}
	catch (error) {
		console.error('Error deploying commands:', error);
	}
})();

// Helper function to get client ID if not provided in .env
async function getClientId() {
	try {
		const response = await fetch('https://discord.com/api/v10/users/@me', {
			headers: {
				Authorization: `Bot ${token}`,
			},
		});
		
		if (!response.ok) {
			throw new Error(`Failed to fetch bot info: ${response.status} ${response.statusText}`);
		}
		
		const data = await response.json();
		console.log(`Retrieved client ID: ${data.id}`);
		return data.id;
	} catch (error) {
		console.error('Error getting client ID:', error);
		process.exit(1);
	}
}