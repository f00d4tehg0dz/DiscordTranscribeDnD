import { NextAuthOptions } from 'next-auth';
import DiscordProvider from 'next-auth/providers/discord';

export const authOptions: NextAuthOptions = {
  providers: [
    DiscordProvider({
      clientId: process.env.DISCORD_CLIENT_ID!,
      clientSecret: process.env.DISCORD_CLIENT_SECRET!,
      authorization: {
        params: {
          scope: 'identify email guilds',
        },
      },
    }),
  ],
  callbacks: {
    async jwt({ token, account }) {
      if (account) {
        token.accessToken = account.access_token;
        // Fetch user's guilds using the access token
        const response = await fetch('https://discord.com/api/users/@me/guilds', {
          headers: {
            Authorization: `Bearer ${account.access_token}`,
          },
        });
        const guilds = await response.json();
        token.guilds = guilds;
      }
      return token;
    },
    async session({ session, token }) {
      session.accessToken = token.accessToken;
      session.guilds = token.guilds;
      return session;
    },
  },
  pages: {
    signIn: '/',
  },
}; 