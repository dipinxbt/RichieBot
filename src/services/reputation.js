// reputation.js — Reputation system service

import { logger } from '../utils/logger.js';
import { ErrorTypes, RichieBotError } from '../utils/errorHandler.js';
import { getGuildConfig, setGuildConfig } from '../services/guildConfig.js';

// ─── Constants ─────────────────────────────────────────────────────────────

const MAX_THRESHOLDS = 20;
const MAX_POINTS_PER_ACTION = 1000;
const MIN_POINTS = 0;

// Time units in milliseconds
const TIME_UNITS = {
  minutes: 60 * 1000,
  days: 24 * 60 * 60 * 1000,
  months: 30 * 24 * 60 * 60 * 1000, // Approximate 30 days
  permanent: null
};

// ─── Config helpers ─────────────────────────────────────────────────────────

/**
 * Returns the guild's reputation configuration.
 * Falls back to sensible defaults when none has been saved yet.
 * @param {import('../utils/database.js').DatabaseClient} client
 * @param {string} guildId
 * @returns {Promise<RepConfig>}
 */
export async function getRepConfig(client, guildId) {
  try {
    const guildConfig = await getGuildConfig(client, guildId);
    return guildConfig.reputation ?? defaultRepConfig();
  } catch (error) {
    logger.error(`[Reputation] getRepConfig failed for guild ${guildId}:`, error);
    return defaultRepConfig();
  }
}

/**
 * Saves the reputation config under `guildConfig.reputation`.
 * @param {*} client
 * @param {string} guildId
 * @param {RepConfig} config
 */
export async function saveRepConfig(client, guildId, config) {
  try {
    const guildConfig = await getGuildConfig(client, guildId);
    guildConfig.reputation = sanitizeRepConfig(config);
    await setGuildConfig(client, guildId, guildConfig);
    logger.info(`[Reputation] Config saved for guild ${guildId}`);
  } catch (error) {
    logger.error(`[Reputation] saveRepConfig failed for guild ${guildId}:`, error);
    if (error instanceof RichieBotError) throw error;
    throw new RichieBotError(
      `Failed to save reputation config: ${error.message}`,
      ErrorTypes.DATABASE,
      'Could not save the reputation configuration. Please try again.'
    );
  }
}

// ─── User data helpers ──────────────────────────────────────────────────────

/**
 * Returns a user's current reputation data, including active role assignments.
 * @param {*} client
 * @param {string} guildId
 * @param {string} userId
 * @returns {Promise<UserRepData>}
 */
export async function getUserRep(client, guildId, userId) {
  try {
    const key = buildRepKey(guildId, userId);
    const data = await client.db.get(key);
    return {
      points: Math.max(MIN_POINTS, Number(data?.points) || 0),
      activeRoles: Array.isArray(data?.activeRoles) ? data.activeRoles : []
    };
  } catch (error) {
    logger.error(`[Reputation] getUserRep failed for ${userId} in ${guildId}:`, error);
    return { points: 0, activeRoles: [] };
  }
}

/**
 * Persists a user's reputation data.
 * @param {*} client
 * @param {string} guildId
 * @param {string} userId
 * @param {UserRepData} data
 */
export async function setUserRep(client, guildId, userId, data) {
  try {
    const key = buildRepKey(guildId, userId);
    await client.db.set(key, {
      points: Math.max(MIN_POINTS, Number(data.points) || 0),
      activeRoles: Array.isArray(data.activeRoles) ? data.activeRoles : []
    });
  } catch (error) {
    logger.error(`[Reputation] setUserRep failed for ${userId} in ${guildId}:`, error);
    if (error instanceof RichieBotError) throw error;
    throw new RichieBotError(
      `Failed to save reputation data: ${error.message}`,
      ErrorTypes.DATABASE,
      'Could not save reputation data. Please try again.'
    );
  }
}

// ─── Core actions ───────────────────────────────────────────────────────────

/**
 * Gives `amount` reputation points to a target user, then resets points to zero.
 * Returns the updated total (which will be zero after reset).
 * @param {*} client
 * @param {string} guildId
 * @param {string} giverId   — admin who ran the command
 * @param {string} targetId  — member receiving rep
 * @param {number} amount
 * @returns {Promise<{ points: number, gained: number, reset: boolean }>}
 */
export async function giveRep(client, guildId, giverId, targetId, amount = 1) {
  validateAmount(amount);

  if (giverId === targetId) {
    throw new RichieBotError(
      'Self-rep is not allowed',
      ErrorTypes.USER_INPUT,
      'You cannot give reputation points to yourself.'
    );
  }

  const current = await getUserRep(client, guildId, targetId);
  const gainedPoints = current.points + amount;
  
  // First, apply rewards with the gained points
  const config = await getRepConfig(client, guildId);
  
  // Reset points to zero
  await setUserRep(client, guildId, targetId, { 
    points: 0, 
    activeRoles: current.activeRoles 
  });

  logger.info(`[Reputation] ${giverId} gave ${amount} rep to ${targetId} in guild ${guildId}. Points reset to zero.`);
  return { points: 0, gained: amount, reset: true, temporaryPoints: gainedPoints };
}

/**
 * Removes `amount` reputation points from a target user (floor at 0).
 * Returns the updated total.
 * @param {*} client
 * @param {string} guildId
 * @param {string} removerId
 * @param {string} targetId
 * @param {number} amount
 * @returns {Promise<{ points: number, lost: number }>}
 */
export async function removeRep(client, guildId, removerId, targetId, amount = 1) {
  validateAmount(amount);

  const current = await getUserRep(client, guildId, targetId);
  const actualLoss = Math.min(amount, current.points); // can't go below 0
  const newPoints = current.points - actualLoss;
  await setUserRep(client, guildId, targetId, { 
    points: newPoints, 
    activeRoles: current.activeRoles 
  });

  logger.info(`[Reputation] ${removerId} removed ${actualLoss} rep from ${targetId} in guild ${guildId}. New total: ${newPoints}`);
  return { points: newPoints, lost: actualLoss };
}

// ─── Leaderboard ─────────────────────────────────────────────────────────────

/**
 * Builds a sorted reputation leaderboard for the guild (using lifetime points, not current).
 * @param {*} client
 * @param {import('discord.js').Guild} guild
 * @param {number} [limit=10]
 * @returns {Promise<Array<{ userId: string, username: string, points: number, rank: number }>>}
 */
export async function getRepLeaderboard(client, guild, limit = 10) {
  try {
    const members = await guild.members.fetch().catch(() => new Map());
    const entries = [];

    // For leaderboard, we track lifetime points, but current implementation only has current points
    for (const [userId, member] of members) {
      if (member.user.bot) continue;
      const data = await getUserRep(client, guild.id, userId);
      // For now, use current points, but we could track lifetime if needed
      if (data.points > 0 || data.activeRoles.length > 0) {
        // Calculate lifetime points as current + sum of thresholds of active roles
        const config = await getRepConfig(client, guild.id);
        const lifetimePoints = data.activeRoles.reduce((sum, ar) => {
          const threshold = config.thresholds.find(t => t.roleId === ar.roleId);
          return sum + (threshold?.points || 0);
        }, data.points);
        
        entries.push({
          userId,
          username: member.user.username,
          displayName: member.displayName,
          points: lifetimePoints,
        });
      }
    }

    entries.sort((a, b) => b.points - a.points);
    entries.forEach((e, i) => { e.rank = i + 1; });
    return entries.slice(0, limit);
  } catch (error) {
    logger.error(`[Reputation] getRepLeaderboard failed for guild ${guild.id}:`, error);
    return [];
  }
}

// ─── Role reward logic ───────────────────────────────────────────────────────

/**
 * Checks the user's temporary point total against configured thresholds,
 * assigns roles with durations, and tracks active assignments.
 *
 * @param {*} client
 * @param {import('discord.js').Guild} guild
 * @param {string} userId
 * @param {number} temporaryPoints — temporary points from giveRep
 * @param {RepConfig} config
 * @returns {Promise<Array<import('discord.js').Role>>} newly-granted roles
 */
export async function checkAndApplyRewards(client, guild, userId, temporaryPoints, config) {
  const newlyGranted = [];

  if (!config?.enabled || !Array.isArray(config.thresholds) || config.thresholds.length === 0) {
    return newlyGranted;
  }

  let member;
  try {
    member = await guild.members.fetch(userId);
  } catch {
    logger.warn(`[Reputation] Could not fetch member ${userId} for role rewards in guild ${guild.id}`);
    return newlyGranted;
  }

  const userData = await getUserRep(client, guild.id, userId);
  const activeRoleIds = new Set(userData.activeRoles.map(ar => ar.roleId));

  // Sort ascending so we apply them bottom-up
  const eligible = config.thresholds
    .filter(t => Number(t.points) <= temporaryPoints && t.roleId)
    .sort((a, b) => a.points - b.points);

  const now = Date.now();

  for (const threshold of eligible) {
    const role = guild.roles.cache.get(threshold.roleId);
    if (!role) {
      logger.warn(`[Reputation] Role ${threshold.roleId} not found in guild ${guild.id}`);
      continue;
    }

    if (activeRoleIds.has(role.id) || member.roles.cache.has(role.id)) continue; // already has it

    try {
      await member.roles.add(role, `Reputation threshold reached: ${threshold.points} pts`);
      
      // Calculate expiration time
      let expiresAt = null;
      if (threshold.durationType !== 'permanent' && threshold.durationValue) {
        const unitMs = TIME_UNITS[threshold.durationType];
        if (unitMs) {
          expiresAt = now + (threshold.durationValue * unitMs);
        }
      }

      // Add to active roles
      userData.activeRoles.push({
        roleId: role.id,
        thresholdPoints: threshold.points,
        grantedAt: now,
        expiresAt
      });

      newlyGranted.push(role);
      logger.info(`[Reputation] Granted role "${role.name}" to ${userId} in guild ${guild.id} (${threshold.points} pts threshold)${expiresAt ? `, expires at ${new Date(expiresAt).toISOString()}` : ', permanent'}`);
    } catch (error) {
      logger.warn(`[Reputation] Failed to assign role ${role.id} to ${userId}: ${error.message}`);
    }
  }

  // Save updated user data
  await setUserRep(client, guild.id, userId, userData);

  return newlyGranted;
}

/**
 * Checks for and revokes expired roles across all guilds.
 * @param {import('../app.js').default} client
 */
export async function processExpiredRoles(client) {
  try {
    logger.info('[Reputation] Processing expired roles...');
    
    if (!client.db) {
      logger.warn('[Reputation] Database not available for expired role processing');
      return;
    }

    let processedCount = 0;
    const now = Date.now();

    // Iterate over all guilds
    for (const [guildId, guild] of client.guilds.cache) {
      try {
        // Get all keys that match our reputation user pattern
        // Get all keys that match our reputation user pattern
        const prefix = `guild:${guildId}:rep:`;
        let keys = await client.db.list(prefix);
        
        if (!Array.isArray(keys)) {
            if (typeof keys === 'object' && keys !== null) {
                keys = Object.keys(keys).filter(key => key.startsWith(prefix));
            } else {
                continue;
            }
        }
        
        for (const key of keys) {
          try {
            const userId = key.substring(prefix.length);
            const userData = await client.db.get(key);
            
            if (!userData || !Array.isArray(userData.activeRoles) || userData.activeRoles.length === 0) {
              continue;
            }

            const activeRoles = [];
            const member = await guild.members.fetch(userId).catch(() => null);

            for (const activeRole of userData.activeRoles) {
              if (activeRole.expiresAt && now >= activeRole.expiresAt) {
                // Role has expired
                if (member) {
                  try {
                    await member.roles.remove(activeRole.roleId, 'Reputation role duration expired');
                    logger.info(`[Reputation] Revoked expired role ${activeRole.roleId} from ${userId} in guild ${guildId}`);
                  } catch (error) {
                    logger.warn(`[Reputation] Failed to revoke expired role from ${userId}:`, error.message);
                  }
                }
                processedCount++;
              } else {
                activeRoles.push(activeRole);
              }
            }

            // Update user data if roles changed
            if (activeRoles.length !== userData.activeRoles.length) {
              await client.db.set(key, { ...userData, activeRoles });
            }
          } catch (error) {
            logger.warn(`[Reputation] Error processing user ${key}:`, error.message);
          }
        }
      } catch (error) {
        logger.warn(`[Reputation] Error processing guild ${guildId}:`, error.message);
      }
    }

    logger.info(`[Reputation] Expired roles processing complete — revoked ${processedCount} role(s)`);
  } catch (error) {
    logger.error('[Reputation] Failed to process expired roles:', error);
  }
}

// ─── Threshold management ────────────────────────────────────────────────────

/**
 * Adds a rep threshold with duration settings. Throws if duplicate points value or limit exceeded.
 * Returns the updated config.
 * @param {RepConfig} config
 * @param {number} points
 * @param {string} roleId
 * @param {string} [durationType]
 * @param {number} [durationValue]
 * @returns {RepConfig}
 */
export function addThreshold(config, points, roleId, durationType, durationValue) {
  if (!Number.isInteger(points) || points < 1) {
    throw new RichieBotError(
      'Points must be a positive integer',
      ErrorTypes.VALIDATION,
      'Threshold points must be a positive whole number.'
    );
  }

  if (!roleId || typeof roleId !== 'string') {
    throw new RichieBotError(
      'Invalid role ID',
      ErrorTypes.VALIDATION,
      'A valid role must be provided for the threshold.'
    );
  }

  // If duration type is not provided or duration value is not provided for non-permanent, default to permanent
  let finalDurationType = 'permanent';
  let finalDurationValue = null;

  if (durationType && ['minutes', 'days', 'months'].includes(durationType)) {
    if (Number.isInteger(durationValue) && durationValue >= 1) {
      finalDurationType = durationType;
      finalDurationValue = durationValue;
    }
  }

  const thresholds = config.thresholds ?? [];

  if (thresholds.length >= MAX_THRESHOLDS) {
    throw new RichieBotError(
      `Threshold limit of ${MAX_THRESHOLDS} reached`,
      ErrorTypes.VALIDATION,
      `You can have at most ${MAX_THRESHOLDS} reputation thresholds.`
    );
  }

  if (thresholds.some(t => t.points === points)) {
    throw new RichieBotError(
      `Threshold at ${points} already exists`,
      ErrorTypes.VALIDATION,
      `A threshold at **${points}** points already exists. Remove it first.`
    );
  }

  return {
    ...config,
    thresholds: [...thresholds, { 
      points, 
      roleId, 
      durationType: finalDurationType, 
      durationValue: finalDurationValue 
    }].sort((a, b) => a.points - b.points),
  };
}

/**
 * Removes a rep threshold by points value.
 * Returns the updated config.
 * @param {RepConfig} config
 * @param {number} points
 * @returns {RepConfig}
 */
export function removeThreshold(config, points) {
  const thresholds = config.thresholds ?? [];
  const idx = thresholds.findIndex(t => t.points === points);

  if (idx === -1) {
    throw new RichieBotError(
      `No threshold found at ${points} points`,
      ErrorTypes.VALIDATION,
      `There is no threshold configured at **${points}** points.`
    );
  }

  return {
    ...config,
    thresholds: thresholds.filter(t => t.points !== points),
  };
}

// ─── Private helpers ─────────────────────────────────────────────────────────

function buildRepKey(guildId, userId) {
  return `guild:${guildId}:rep:${userId}`;
}

function defaultRepConfig() {
  return {
    enabled: true,
    thresholds: [],
    announceChannel: null,
  };
}

function sanitizeRepConfig(config) {
  return {
    enabled: Boolean(config?.enabled ?? true),
    thresholds: (config?.thresholds ?? [])
      .filter(t => 
        Number.isInteger(t.points) && 
        t.points > 0 && 
        typeof t.roleId === 'string'
      )
      .map(t => { 
        let durationType = 'permanent';
        let durationValue = null;
        
        if (t.durationType && ['minutes', 'days', 'months'].includes(t.durationType)) {
          if (Number.isInteger(t.durationValue) && t.durationValue >= 1) {
            durationType = t.durationType;
            durationValue = t.durationValue;
          }
        }

        return { 
          points: t.points, 
          roleId: t.roleId, 
          durationType,
          durationValue
        };
      })
      .sort((a, b) => a.points - b.points)
      .slice(0, MAX_THRESHOLDS),
    announceChannel: config?.announceChannel ?? null,
  };
}

function validateAmount(amount) {
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_POINTS_PER_ACTION) {
    throw new RichieBotError(
      `Invalid rep amount: ${amount}`,
      ErrorTypes.VALIDATION,
      `Amount must be a whole number between 1 and ${MAX_POINTS_PER_ACTION}.`
    );
  }
}

/**
 * @typedef {{ enabled: boolean, thresholds: Array<Threshold>, announceChannel: string|null }} RepConfig
 * @typedef {{ points: number, roleId: string, durationType: string, durationValue: number|null }} Threshold
 * @typedef {{ points: number, activeRoles: Array<ActiveRoleAssignment> }} UserRepData
 * @typedef {{ roleId: string, thresholdPoints: number, grantedAt: number, expiresAt: number|null }} ActiveRoleAssignment
 */
