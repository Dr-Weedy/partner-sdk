<?php

/**
 * For projects without Composer: require 'partner-sdk/php/autoload.php';
 */
spl_autoload_register(function ($class)
{
    if (strpos($class, 'DrWeedy\\') === 0)
    {
        $file = __DIR__ . '/src/' . str_replace('\\', '/', substr($class, 8)) . '.php';
        if (is_file($file))
        {
            require $file;
        }
    }
});
