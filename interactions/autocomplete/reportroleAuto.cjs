'use strict';

const rolesConfig = require('../../utils/rolesConfig.cjs');

function normalizeDbKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[()']/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

module.exports = {
  commandName: 'reportrole',
  optionName: 'pokemon',

  async execute(interaction) {
    const focused = interaction.options.getFocused() || '';
    const choices = rolesConfig.pokemonRoles
      .map(pokemon => ({
        name: pokemon.label,
        value: normalizeDbKey(pokemon.label)
      }))
      .filter(choice =>
        choice.name.toLowerCase().includes(focused.toLowerCase())
      )
      .slice(0, 25);

    await interaction.respond(choices);
  }
};
