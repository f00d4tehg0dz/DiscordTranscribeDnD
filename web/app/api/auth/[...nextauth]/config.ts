import { NextAuthOptions } from 'next-auth';
import DiscordProvider from 'next-auth/providers/discord';

interface DiscordGuild {
  id: string;
  name: string;
  icon: string | null;
  owner: boolean;
}

if (!process.env.DISCORD_CLIENT_ID) {
  throw new Error('DISCORD_CLIENT_ID is not set');
}

if (!process.env.DISCORD_CLIENT_SECRET) {
  throw new Error('DISCORD_CLIENT_SECRET is not set');
}

if (!process.env.NEXTAUTH_SECRET) {
  throw new Error('NEXTAUTH_SECRET is not set');
}

export const authOptions: NextAuthOptions = {
  providers: [
    DiscordProvider({
      clientId: process.env.DISCORD_CLIENT_ID,
      clientSecret: process.env.DISCORD_CLIENT_SECRET,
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
        try {
          console.log('Fetching guilds for user...');
          const response = await fetch('https://discord.com/api/users/@me/guilds', {
            headers: {
              Authorization: `Bearer ${account.access_token}`,
            },
          });

          if (!response.ok) {
            console.error('Failed to fetch guilds:', response.status, response.statusText);
            throw new Error(`Failed to fetch guilds: ${response.status} ${response.statusText}`);
          }

          const guilds = await response.json();
          console.log('Fetched guilds:', guilds.length);
          
          // Only store essential guild information
          token.guilds = guilds.map((guild: DiscordGuild) => ({
            id: guild.id,
            name: guild.name,
            icon: guild.icon,
            owner: guild.owner,
          }));
          if (token.guilds) {
            console.log('Stored guilds in token:', token.guilds.length);
          }
        } catch (error) {
          console.error('Error fetching guilds:', error);
          token.guilds = [];
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (token) {
        session.accessToken = token.accessToken;
        session.guilds = token.guilds || [];
        console.log('Session guilds:', session.guilds.length);
      }
      return session;
    },
  },
  pages: {
    signIn: '/',
    error: '/auth/error',
  },
  debug: process.env.NODE_ENV === 'development',
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  cookies: {
    sessionToken: {
      name: `__Secure-next-auth.session-token`,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: true,
      },
    },
  },
}; 