/**
 * Opens the "Edit visually" store view list once the form has loaded, after "Save and edit visually" saved a page or
 * block shown in several store views (spec 04, section 3.6).
 */
define(['jquery'], function ($) {
    'use strict';

    return function (config, element) {
        setTimeout(function () {
            $(element).trigger('click');
        }, 0);
    };
});
