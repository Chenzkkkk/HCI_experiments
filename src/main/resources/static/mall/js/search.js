$(function () {
    preserveShopGuideSearchParams();
    $('#keyword').keypress(function (e) {
        var key = e.which; //e.which是按键的值
        if (key == 13) {
            var q = $(this).val();
            var c = $('#goodsCategoryId').val() || '';
            if (q && q != '') {
                window.location.href = buildSearchUrl(q, c);
            }
        }
    });

    /**
     * 查询购物车数量
     */
    $.get(_ctx + 'shopCart/getUserShopCartCount', function (res) {
        if (res.code == 200) {
            $('#shopCatCount').text(res.map.count);
        }
    });
});

function search() {
    var q = $('#keyword').val();
    var c = $('#goodsCategoryId').val() || '';
    if (q && q != '') {
        window.location.href = buildSearchUrl(q, c);
    } else {
        $('#keyword').attr('placeholder', '请输入商品信息');
    }
}

function buildSearchUrl(keyword, categoryId) {
    var params = ['keyword=' + encodeURIComponent(keyword || '')];
    params.push('goodsCategoryId=' + encodeURIComponent(categoryId || ''));
    var session = activeShopGuideSession();
    if (session && session.taskId && !session.completed) {
        params.push('sgExp=1');
        if (session.need && session.need.kind) {
            params.push('sgKind=' + encodeURIComponent(session.need.kind));
        }
    }
    return _ctx + 'search?' + params.join('&');
}

function activeShopGuideSession() {
    try {
        return JSON.parse(window.localStorage.getItem('shopguide.session.v3') || 'null');
    } catch (e) {
        return null;
    }
}

function preserveShopGuideSearchParams() {
    var session = activeShopGuideSession();
    if (!session || !session.taskId || session.completed) {
        return;
    }
    var kind = session.need && session.need.kind ? session.need.kind : '';
    document.querySelectorAll('a[href]').forEach(function (anchor) {
        var raw = anchor.getAttribute('href') || '';
        if (!raw || raw === '##' || raw.indexOf('/search') < 0 && raw.indexOf('search?') !== 0) {
            return;
        }
        try {
            var url = new URL(raw, window.location.href);
            url.searchParams.set('sgExp', '1');
            if (kind) {
                url.searchParams.set('sgKind', kind);
            }
            anchor.setAttribute('href', url.pathname + url.search);
        } catch (e) {
            // Keep original link if the browser cannot parse it.
        }
    });
}
