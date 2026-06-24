// reminderUtils.js

import crypto from 'crypto';
import { EmbedBuilder } from 'discord.js';
import { getColor } from '../config/bot.js';

const INTERVAL_MS = {
  hourly: 60 * 60 * 1000,
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
  monthly: 30 * 24 * 60 * 60 * 1000,
};

const MAX_REMINDERS_PER_USER = 25;
const MAX_SCHEDULES_PER_GUILD = 20;

export function generateShortId() {
  return crypto.randomBytes(3).toString('hex');
}

export function parseIntervalToMs(interval) {
  return INTERVAL_MS[interval] || null;
}

export function formatTimeRemaining(ms) {
  if (ms <= 0) return 'now';

  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours % 24 > 0) parts.push(`${hours % 24}h`);
  if (minutes % 60 > 0) parts.push(`${minutes % 60}m`);
  if (parts.length === 0) parts.push(`${seconds}s`);

  return parts.join(' ') + ' remaining';
}

export function createReminderEmbed(reminder, client) {
  return new EmbedBuilder()
    .setTitle('⏰ Reminder Set')
    .setDescription(`Your reminder has been scheduled!`)
    .addFields(
      { name: 'Message', value: reminder.message },
      { name: 'ID', value: `\`${reminder.id}\``, inline: true },
      { name: 'Fires', value: `<t:${Math.floor(reminder.endsAt / 1000)}:R>`, inline: true }
    )
    .setColor(getColor('info'))
    .setTimestamp();
}

export function createReminderNotifyEmbed(reminder, client) {
  return new EmbedBuilder()
    .setTitle('⏰ Reminder!')
    .setDescription(`<@${reminder.userId}> Here's your reminder:`)
    .addFields({ name: 'Message', value: reminder.message })
    .setColor(getColor('warning'))
    .setTimestamp();
}

export function createScheduleEmbed(schedule, client) {
  return new EmbedBuilder()
    .setTitle('📅 Scheduled Message')
    .setDescription(schedule.message)
    .addFields(
      { name: 'Channel', value: `<#${schedule.channelId}>`, inline: true },
      { name: 'Interval', value: schedule.interval, inline: true },
      { name: 'ID', value: `\`${schedule.id}\``, inline: true }
    )
    .setColor(getColor('info'))
    .setTimestamp();
}

export { MAX_REMINDERS_PER_USER, MAX_SCHEDULES_PER_GUILD, INTERVAL_MS };
