local function debugPrint(...)
    if Config.Debug then print('^3[DONxDEV Bridge]^7', ...) end
end

local function getLicense(src)
    for _, identifier in ipairs(GetPlayerIdentifiers(src)) do
        if identifier:sub(1, 8) == 'license:' then return identifier end
    end
    return nil
end

local function getIdentifiers(src)
    local result = {}
    for _, identifier in ipairs(GetPlayerIdentifiers(src)) do
        local kind, value = identifier:match('([^:]+):(.+)')
        if kind and value then result[#result+1] = { type=kind, value=value } end
    end
    return result
end

local function post(path, data, cb)
    PerformHttpRequest(Config.ApiBaseUrl .. path, function(code, body, headers)
        if cb then cb(code, body) end
    end, 'POST', json.encode(data), {
        ['Content-Type']='application/json',
        ['X-DONXDEV-Bridge-Key']=Config.BridgeKey
    })
end

local function get(path, cb)
    PerformHttpRequest(Config.ApiBaseUrl .. path, function(code, body)
        local ok, decoded = pcall(json.decode, body or '{}')
        cb(code, ok and decoded or {})
    end, 'GET', '', { ['X-DONXDEV-Bridge-Key']=Config.BridgeKey })
end

AddEventHandler('playerJoining', function()
    local src = source
    local license = getLicense(src)
    if not license then return end
    local name = GetPlayerName(src) or ('Player ' .. src)
    post('/api/bridge/player-join', {
        license=license, name=name, identifiers=getIdentifiers(src)
    }, function(code) debugPrint('join sync', src, code) end)
end)

AddEventHandler('playerDropped', function()
    local src = source
    local license = getLicense(src)
    if not license then return end
    post('/api/bridge/player-leave', { license=license },
        function(code) debugPrint('leave sync', src, code) end)
end)


-- Optional whitelist enforcement. Set ENFORCE_WHITELIST=1 in the API environment.
-- The player must have a Discord identifier linked to an approved website application.
AddEventHandler('playerConnecting', function(playerName, setKickReason, deferrals)
    local src = source
    local license = getLicense(src)
    if not license then return end
    deferrals.defer()
    Wait(0)
    deferrals.update('Checking DONxDEV whitelist...')
    get('/api/bridge/check-whitelist/' .. license, function(code, data)
        if code ~= 200 or data.enabled ~= true or data.allowed == true then
            deferrals.done()
        else
            deferrals.done('You are not whitelisted. Apply through the community website.')
        end
    end)
end)

-- Ban checks can be integrated into your existing deferrals/connection flow.
-- This resource deliberately does not kick players automatically until your server's
-- identifier and whitelist policy has been reviewed and enabled.
exports('CheckWebBan', function(license, cb)
    get('/api/bridge/check-ban/' .. license, function(code, data)
        cb(code == 200 and data.banned == true, data.ban)
    end)
end)

print('^2[DONxDEV Bridge]^7 loaded. Framework: ' .. tostring(Config.Framework))
