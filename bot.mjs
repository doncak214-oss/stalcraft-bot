import {
  Client,
  GatewayIntentBits,
  Events,
  REST,
  Routes,
  SlashCommandBuilder,
} from "discord.js";

const TOKEN = process.env.DISCORD_BOT_TOKEN;
if (!TOKEN) {
  console.error("Missing DISCORD_BOT_TOKEN environment variable");
  process.exit(1);
}

const STALCRAFTHQ_API = "https://stalcrafthq.com/api/characters";
const VALID_REGIONS = ["RU", "EU", "NA", "ASIA"];

async function fetchStats(region, nickname) {
  const url = `${STALCRAFTHQ_API}/${region}/${encodeURIComponent(nickname)}`;
  const res = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      Referer: "https://stalcrafthq.com/characters",
    },
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) return null;

  const data = await res.json();
  if (!data.stats) return null;

  const getStat = (id) => {
    const entry = data.stats.find((s) => s.id === id);
    return entry ? Math.round(Number(entry.value)) : 0;
  };

  const kills = getStat("kil");
  const deathsFromBullets = getStat("bul-dea");
  const kd = deathsFromBullets > 0
    ? (kills / deathsFromBullets).toFixed(2)
    : kills.toFixed(2);

  const playtimeMs = Number(data.stats.find((s) => s.id === "pla-tim")?.value ?? 0);
  const totalSeconds = Math.floor(playtimeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  return {
    kills,
    deathsFromBullets,
    kd,
    timePlayed: `${hours}h ${minutes}m`,
  };
}

const statsCommand = new SlashCommandBuilder()
  .setName("stats")
  .setDescription("Look up a Stalcraft player's stats")
  .addStringOption((opt) =>
    opt.setName("nickname").setDescription("Player nickname").setRequired(true)
  )
  .addStringOption((opt) =>
    opt
      .setName("region")
      .setDescription("Server region (default: EU)")
      .setRequired(false)
      .addChoices(
        { name: "RU", value: "RU" },
        { name: "EU", value: "EU" },
        { name: "NA", value: "NA" },
        { name: "ASIA", value: "ASIA" }
      )
  );

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once(Events.ClientReady, async (c) => {
  console.log(`Bot ready: ${c.user.tag}`);
  const rest = new REST().setToken(TOKEN);
  await rest.put(Routes.applicationCommands(c.user.id), {
    body: [statsCommand.toJSON()],
  });
  console.log("Slash commands registered");
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== "stats") return;

  const nickname = interaction.options.getString("nickname", true);
  const region = (interaction.options.getString("region") ?? "EU").toUpperCase();

  if (!VALID_REGIONS.includes(region)) {
    await interaction.reply({ content: `Unknown region **${region}**.`, ephemeral: true });
    return;
  }

  await interaction.deferReply();

  try {
    const stats = await fetchStats(region, nickname);
    if (!stats) {
      await interaction.editReply(`❌ Player **${nickname}** not found on **${region}**.`);
      return;
    }

    await interaction.editReply([
      `**${nickname}** — ${region}`,
      `Kills: **${stats.kills}**`,
      `Deaths from bullets: **${stats.deathsFromBullets}**`,
      `K/D: **${stats.kd}**`,
      `Time in game: **${stats.timePlayed}**`,
    ].join("\n"));
  } catch (err) {
    console.error("Error fetching stats:", err);
    await interaction.editReply("❌ Something went wrong. Please try again.");
  }
});

client.login(TOKEN);
