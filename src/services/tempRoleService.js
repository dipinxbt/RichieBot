// src/services/tempRoleService.js
import { logger } from '../utils/logger.js';
import { ErrorTypes, RichieBotError } from '../utils/errorHandler.js';

// Time units in milliseconds
const TIME_UNITS = {
    minutes: 60 * 1000,
    days: 24 * 60 * 60 * 1000,
    months: 30 * 24 * 60 * 60 * 1000 // Approximate 30 days
};

/**
 * Builds the database key for a temporary role
 */
function buildTempRoleKey(guildId, userId, roleId) {
    return `guild:${guildId}:temp-role:${userId}:${roleId}`;
}

/**
 * Gives a temporary role to a user
 */
export async function giveTempRole(client, guild, userId, roleId, durationType, durationValue) {
    try {
        if (!guild.members.me.permissions.has('ManageRoles')) {
            throw new RichieBotError(
                'Missing permissions',
                ErrorTypes.PERMISSION,
                'I need the "Manage Roles" permission to assign roles.'
            );
        }

        const role = guild.roles.cache.get(roleId);
        if (!role) {
            throw new RichieBotError(
                'Role not found',
                ErrorTypes.USER_INPUT,
                'Could not find that role.'
            );
        }

        if (guild.members.me.roles.highest.comparePositionTo(role) <= 0) {
            throw new RichieBotError(
                'Role hierarchy issue',
                ErrorTypes.PERMISSION,
                `I cannot assign the role "${role.name}" because it is above or equal to my highest role.`
            );
        }

        const member = await guild.members.fetch(userId).catch(() => null);
        if (!member) {
            throw new RichieBotError(
                'Member not found',
                ErrorTypes.USER_INPUT,
                'Could not find that member in this server.'
            );
        }

        if (!durationValue || durationValue < 1) {
            throw new RichieBotError(
                'Invalid duration',
                ErrorTypes.USER_INPUT,
                'Duration value must be at least 1.'
            );
        }

        const now = Date.now();
        const expiresAt = now + (durationValue * TIME_UNITS[durationType]);

        // Add the role to the member
        await member.roles.add(role, `Temporary role assigned (duration: ${durationType} ${durationValue})`);

        // Store in database
        const key = buildTempRoleKey(guild.id, userId, roleId);
        await client.db.set(key, {
            guildId: guild.id,
            userId,
            roleId,
            durationType,
            durationValue,
            assignedAt: now,
            expiresAt
        });

        logger.info(`[TempRole] Assigned role ${roleId} to ${userId} in guild ${guild.id} (expires ${new Date(expiresAt).toISOString()})`);

        return { role, expiresAt };
    } catch (error) {
        if (error instanceof RichieBotError) throw error;
        logger.error('[TempRole] giveTempRole error:', error);
        throw new RichieBotError(
            'Failed to assign temporary role',
            ErrorTypes.DATABASE,
            'Something went wrong while assigning the temporary role.'
        );
    }
}

/**
 * Removes a temporary role from a user early
 */
export async function removeTempRole(client, guild, userId, roleId) {
    try {
        if (!guild.members.me.permissions.has('ManageRoles')) {
            throw new RichieBotError(
                'Missing permissions',
                ErrorTypes.PERMISSION,
                'I need the "Manage Roles" permission to remove roles.'
            );
        }

        const key = buildTempRoleKey(guild.id, userId, roleId);
        const data = await client.db.get(key);

        const member = await guild.members.fetch(userId).catch(() => null);
        if (member) {
            const role = guild.roles.cache.get(roleId);
            if (role) {
                await member.roles.remove(role, 'Temporary role removed early').catch(() => {});
            }
        }

        await client.db.delete(key);
        logger.info(`[TempRole] Removed role ${roleId} from ${userId} in guild ${guild.id}`);

        return true;
    } catch (error) {
        if (error instanceof RichieBotError) throw error;
        logger.error('[TempRole] removeTempRole error:', error);
        throw new RichieBotError(
            'Failed to remove temporary role',
            ErrorTypes.DATABASE,
            'Something went wrong while removing the temporary role.'
        );
    }
}

/**
 * Gets all temporary roles for a user
 */
export async function getUserTempRoles(client, guildId, userId) {
    try {
        const keys = await client.db.list(`guild:${guildId}:temp-role:${userId}:`);
        const roles = [];

        for (const key of keys) {
            const data = await client.db.get(key);
            if (data) {
                roles.push(data);
            }
        }

        return roles;
    } catch (error) {
        logger.error('[TempRole] getUserTempRoles error:', error);
        return [];
    }
}

/**
 * Processes and revokes all expired temporary roles across all guilds
 */
export async function processExpiredTempRoles(client) {
    try {
        logger.info('[TempRole] Processing expired temporary roles...');
        
        if (!client.db) {
            logger.warn('[TempRole] Database not available');
            return;
        }

        let processedCount = 0;
        const now = Date.now();

        // Iterate over all guilds
        for (const [guildId, guild] of client.guilds.cache) {
            try {
                // Get all temp role keys for this guild
                const keys = await client.db.list(`guild:${guildId}:temp-role:`);
                
                for (const key of keys) {
                    try {
                        const data = await client.db.get(key);
                        if (!data) {
                            await client.db.delete(key); // Clean up invalid data
                            continue;
                        }

                        // Check if expired
                        if (data.expiresAt && now >= data.expiresAt) {
                            // Revoke the role
                            const member = await guild.members.fetch(data.userId).catch(() => null);
                            if (member) {
                                const role = guild.roles.cache.get(data.roleId);
                                if (role) {
                                    try {
                                        await member.roles.remove(role, 'Temporary role duration expired');
                                        logger.info(`[TempRole] Revoked expired role ${data.roleId} from ${data.userId} in guild ${guildId}`);
                                    } catch (error) {
                                        logger.warn(`[TempRole] Failed to revoke expired role:`, error.message);
                                    }
                                }
                            }

                            // Remove from database
                            await client.db.delete(key);
                            processedCount++;
                        }
                    } catch (error) {
                        logger.warn(`[TempRole] Error processing key ${key}:`, error.message);
                    }
                }
            } catch (error) {
                logger.warn(`[TempRole] Error processing guild ${guildId}:`, error.message);
            }
        }

        logger.info(`[TempRole] Expired role processing complete — revoked ${processedCount} role(s)`);
    } catch (error) {
        logger.error('[TempRole] processExpiredTempRoles error:', error);
    }
}
