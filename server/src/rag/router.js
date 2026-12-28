const { retrieveRelevantChunks } = require('./retriever');

/**
 * Semantic + Keyword AI Router (inspired by Nyai Support Super Agent -> Specialized Agent architecture).
 * Only runs when the entry agent is a Super Agent with enable_router = 1.
 * Strictly preserves Knowledge Isolation: specialized agents never leak to each other directly.
 */
function routeToSpecializedAgent(db, superAgent, query) {
  if (superAgent.agent_role !== 'super' || !superAgent.enable_router) {
    return {
      routed: false,
      targetAgent: superAgent,
      reason: null,
      candidates: [],
    };
  }

  const qLower = String(query || '').toLowerCase();

  // Check if superAgent's own API connector explicitly matches this query
  const superConnectors = db
    .prepare('SELECT trigger_keywords FROM api_connectors WHERE agent_id = ? AND enabled = 1')
    .all(superAgent.id);

  for (const conn of superConnectors) {
    const kws = splitKeywords(conn.trigger_keywords);
    if (kws.some((kw) => kw && qLower.includes(kw))) {
      return {
        routed: false,
        targetAgent: superAgent,
        reason: 'Ditangani langsung oleh Super Agent (cocok dengan API Connector Super Agent).',
        candidates: [],
      };
    }
  }

  // Score Super Agent's own knowledge base & keywords
  const superChunks = retrieveRelevantChunks(db, superAgent.id, query, { topK: 2 });
  const superRagScore = superChunks[0]?.score || 0;
  const superKwMatches = countKeywordMatches(qLower, superAgent.routing_keywords);
  const superTotal = superRagScore + superKwMatches * 1.1;

  // Evaluate all active Specialized Agents
  const specializedAgents = db
    .prepare(
      `SELECT * FROM agents
       WHERE id != ? AND status = 'active' AND agent_role = 'specialized'`
    )
    .all(superAgent.id)
    .map((a) => ({ ...a }));

  if (!specializedAgents.length) {
    return { routed: false, targetAgent: superAgent, reason: null, candidates: [] };
  }

  const evaluated = specializedAgents.map((spec) => {
    const kwMatches = countKeywordMatches(qLower, spec.routing_keywords);
    const chunks = retrieveRelevantChunks(db, spec.id, query, { topK: 2 });
    const ragScore = chunks[0]?.score || 0;

    // Also check if specialized agent has matching API connector triggers
    const specConns = db
      .prepare('SELECT trigger_keywords FROM api_connectors WHERE agent_id = ? AND enabled = 1')
      .all(spec.id);
    let toolBonus = 0;
    for (const c of specConns) {
      if (countKeywordMatches(qLower, c.trigger_keywords) > 0) {
        toolBonus += 2.2;
      }
    }

    const totalScore = Number((ragScore * 1.15 + kwMatches * 1.35 + toolBonus).toFixed(3));
    return {
      agent: spec,
      kwMatches,
      ragScore,
      toolBonus,
      totalScore,
    };
  });

  evaluated.sort((a, b) => b.totalScore - a.totalScore);
  const best = evaluated[0];

  // Route to specialized agent if it clearly outperforms Super Agent and meets minimum relevance
  const shouldRoute =
    best &&
    best.totalScore >= 1.1 &&
    (best.totalScore > superTotal * 1.15 || (best.kwMatches > 0 && superKwMatches === 0));

  if (shouldRoute) {
    return {
      routed: true,
      targetAgent: best.agent,
      fromAgent: {
        id: superAgent.id,
        slug: superAgent.slug,
        name: superAgent.name,
      },
      toAgent: {
        id: best.agent.id,
        slug: best.agent.slug,
        name: best.agent.name,
        opd_name: best.agent.opd_name,
      },
      score: best.totalScore,
      reason:
        best.toolBonus > 0
          ? `Intent cocok dengan layanan live API milik ${best.agent.name}.`
          : `Intent & relevansi semantik lebih cocok ditangani oleh Specialized Agent ${best.agent.name} (skor ${best.totalScore} vs Super Agent ${superTotal.toFixed(2)}).`,
      candidates: evaluated.slice(0, 3).map((e) => ({
        name: e.agent.name,
        slug: e.agent.slug,
        score: e.totalScore,
      })),
    };
  }

  return {
    routed: false,
    targetAgent: superAgent,
    reason: 'Ditangani langsung oleh Super Agent.',
    candidates: evaluated.slice(0, 3).map((e) => ({
      name: e.agent.name,
      slug: e.agent.slug,
      score: e.totalScore,
    })),
  };
}

function splitKeywords(str) {
  return String(str || '')
    .toLowerCase()
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
}

function countKeywordMatches(qLower, keywordsStr) {
  const kws = splitKeywords(keywordsStr);
  let count = 0;
  for (const kw of kws) {
    // Word boundary-ish match for short keywords like "kk"
    if (kw.length <= 3) {
      const re = new RegExp(`(^|[^a-z0-9])${escapeRegExp(kw)}([^a-z0-9]|$)`, 'i');
      if (re.test(qLower)) count += 1;
    } else if (qLower.includes(kw)) {
      count += 1;
    }
  }
  return count;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = {
  routeToSpecializedAgent,
};
